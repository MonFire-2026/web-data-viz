const CORES_PICOS = { navy: '#1d293d', vermelho: '#dc2626' };
const DIAS_SEMANA = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const ID_EMPRESA_PICOS = Number(sessionStorage.ID_EMPRESA);
const METRICAS_PICOS = {
    CPU_USO: { nome: 'CPU', direcao: 'alto' },
    RAM_USO: { nome: 'RAM', direcao: 'alto' },
    DISCO_USO: { nome: 'Disco', direcao: 'alto' },
    REDE_RECEBIDA: { nome: 'Rede recebida', direcao: 'baixo' },
    REDE_ENVIADA: { nome: 'Rede enviada', direcao: 'baixo' }
};

let graficoBoxplot;
let maquinasAtivasPicos = [];

if (window.ChartBoxPlot) {
    Chart.register(ChartBoxPlot.BoxPlotController, ChartBoxPlot.BoxAndWiskers);
}

document.addEventListener('DOMContentLoaded', function () {
    // Mantém o enquadramento inicial combinado para deixar o início dos gráficos visível.
    if (window.location.hash === '' && window.scrollY === 0) {
        window.requestAnimationFrame(function () { window.scrollTo(0, 100); });
    }
    carregarMaquinasPicos();
    document.getElementById('filtroPeriodo').addEventListener('change', carregarDashboardPicos);
    document.getElementById('filtroComponente').addEventListener('change', carregarDashboardPicos);
    document.getElementById('filtroMaquina').addEventListener('change', tratarMudancaMaquinasDashboard);
    document.getElementById('relatorioMaquina').addEventListener('change', tratarMudancaMaquinasRelatorio);
    document.getElementById('abrirModalRelatorio').addEventListener('click', abrirModalRelatorioPicos);
    document.getElementById('fecharModalRelatorio').addEventListener('click', fecharModalRelatorioPicos);
    document.getElementById('cancelarModalRelatorio').addEventListener('click', fecharModalRelatorioPicos);
    document.getElementById('formRelatorioPicos').addEventListener('submit', gerarRelatorioPicos);
});

async function carregarMaquinasPicos() {
    const status = document.getElementById('statusPicos');
    if (!Number.isInteger(ID_EMPRESA_PICOS) || ID_EMPRESA_PICOS <= 0) {
        status.textContent = 'Não foi possível identificar a empresa do usuário.';
        return;
    }
    try {
        const resposta = await fetch(`/maquinas/listar/${ID_EMPRESA_PICOS}`, { cache: 'no-store' });
        if (!resposta.ok) throw new Error('Não foi possível carregar a lista de servidores.');
        maquinasAtivasPicos = (await resposta.json()).filter(function (maquina) {
            return maquina.situacao === 'ATIVA';
        });
        preencherOpcoesMaquinas('filtroMaquina', maquinasAtivasPicos, true);
        preencherOpcoesMaquinas('relatorioMaquina', maquinasAtivasPicos, true);
        carregarDashboardPicos();
    } catch (erro) {
        status.textContent = erro.message || 'Não foi possível carregar a lista de servidores.';
    }
}

function preencherOpcoesMaquinas(idContainer, maquinas, selecionadas) {
    const container = document.getElementById(idContainer);
    const todas = container.querySelector('[data-todas-maquinas]');
    container.replaceChildren();
    todas.checked = selecionadas;
    container.appendChild(todas.parentElement);
    maquinas.forEach(function (maquina) {
        const label = document.createElement('label');
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.value = maquina.id;
        input.checked = selecionadas;
        input.dataset.maquina = 'true';
        label.append(input, document.createTextNode(` ${maquina.nome}`));
        container.appendChild(label);
    });
}

function tratarMudancaMaquinasDashboard(evento) {
    sincronizarCheckboxes(evento, 'filtroMaquina');
    const selecao = obterSelecaoMaquinas('filtroMaquina');
    if (Array.isArray(selecao) && selecao.length === 0) {
        evento.target.checked = true;
        sincronizarCheckboxes(evento, 'filtroMaquina');
        atualizarResumoMaquinas();
        document.getElementById('statusPicos').textContent = 'Selecione ao menos uma máquina ou marque “Todas as máquinas”.';
        return;
    }
    atualizarResumoMaquinas();
    carregarDashboardPicos();
}

function tratarMudancaMaquinasRelatorio(evento) {
    sincronizarCheckboxes(evento, 'relatorioMaquina');
    const selecao = obterSelecaoMaquinas('relatorioMaquina');
    if (Array.isArray(selecao) && selecao.length === 0) {
        evento.target.checked = true;
        sincronizarCheckboxes(evento, 'relatorioMaquina');
        document.getElementById('statusPicos').textContent = 'O relatório precisa incluir ao menos uma máquina.';
    }
}

function sincronizarCheckboxes(evento, idContainer) {
    const container = document.getElementById(idContainer);
    const mestre = container.querySelector('[data-todas-maquinas]');
    const individuais = Array.from(container.querySelectorAll('[data-maquina]'));
    if (evento.target === mestre) {
        individuais.forEach(function (checkbox) { checkbox.checked = mestre.checked; });
    } else {
        mestre.checked = individuais.length > 0 && individuais.every(function (checkbox) { return checkbox.checked; });
    }
}

function obterSelecaoMaquinas(idContainer) {
    const container = document.getElementById(idContainer);
    if (container.querySelector('[data-todas-maquinas]').checked) return null;
    return Array.from(container.querySelectorAll('[data-maquina]:checked')).map(function (checkbox) {
        return Number(checkbox.value);
    });
}

function atualizarResumoMaquinas() {
    const container = document.getElementById('filtroMaquina');
    const selecionadas = obterSelecaoMaquinas('filtroMaquina');
    const resumo = document.getElementById('resumoMaquinasPicos');
    if (selecionadas === null) resumo.textContent = 'Todas as máquinas';
    else if (selecionadas.length === maquinasAtivasPicos.length) resumo.textContent = 'Todas as máquinas';
    else resumo.textContent = `${selecionadas.length} máquina(s) selecionada(s)`;
    if (maquinasAtivasPicos.length === 0) resumo.textContent = 'Nenhuma máquina ativa';
    container.setAttribute('aria-label', 'Máquinas para análise');
}

function abrirModalRelatorioPicos() {
    const escolhasDashboard = obterSelecaoMaquinas('filtroMaquina');
    preencherOpcoesMaquinas('relatorioMaquina', maquinasAtivasPicos, escolhasDashboard === null);
    if (Array.isArray(escolhasDashboard)) {
        document.querySelectorAll('#relatorioMaquina [data-maquina]').forEach(function (checkbox) {
            checkbox.checked = escolhasDashboard.includes(Number(checkbox.value));
        });
        document.querySelector('#relatorioMaquina [data-todas-maquinas]').checked =
            escolhasDashboard.length === maquinasAtivasPicos.length;
    }
    document.getElementById('relatorioComponente').value = document.getElementById('filtroComponente').value;
    document.getElementById('relatorioPeriodo').value = document.getElementById('filtroPeriodo').value;
    document.getElementById('modalRelatorioPicos').showModal();
}

function fecharModalRelatorioPicos() {
    document.getElementById('modalRelatorioPicos').close();
}

async function gerarRelatorioPicos(evento) {
    evento.preventDefault();
    const janelaRelatorio = window.open('', '_blank');
    const status = document.getElementById('statusPicos');
    if (!janelaRelatorio) {
        status.textContent = 'O navegador bloqueou a abertura do relatório. Permita pop-ups para este site e tente novamente.';
        return;
    }
    const idMaquinas = obterSelecaoMaquinas('relatorioMaquina');
    if (Array.isArray(idMaquinas) && idMaquinas.length === 0) {
        janelaRelatorio.close();
        status.textContent = 'Selecione ao menos uma máquina ou marque “Todas as máquinas” para o relatório.';
        return;
    }
    janelaRelatorio.document.write('<p style="font-family:Arial,sans-serif;padding:24px">Gerando relatório...</p>');
    janelaRelatorio.document.close();
    const codigo = document.getElementById('relatorioComponente').value;
    const dias = document.getElementById('relatorioPeriodo').value;
    try {
        const resumo = await buscarResumoPicos({ codigo: codigo, dias: dias, idMaquinas: idMaquinas });
        const nomesMaquinas = idMaquinas === null ? 'Todas as máquinas' : maquinasAtivasPicos
            .filter(function (maquina) { return idMaquinas.includes(Number(maquina.id)); })
            .map(function (maquina) { return maquina.nome; }).join(', ');
        const nomeComponente = document.getElementById('relatorioComponente').selectedOptions[0].textContent;
        const nomePeriodo = document.getElementById('relatorioPeriodo').selectedOptions[0].textContent;
        janelaRelatorio.document.open();
        janelaRelatorio.document.write(montarDocumentoRelatorioPicos(resumo, nomesMaquinas, nomeComponente, nomePeriodo));
        janelaRelatorio.document.close();
        fecharModalRelatorioPicos();
        window.setTimeout(function () { janelaRelatorio.print(); }, 500);
    } catch (erro) {
        janelaRelatorio.close();
        status.textContent = erro.message || 'Não foi possível gerar o relatório.';
    }
}

async function buscarResumoPicos(filtros) {
    const parametros = new URLSearchParams({ dias: filtros.dias, codigo: filtros.codigo });
    if (filtros.idMaquinas !== null) parametros.set('idMaquinas', filtros.idMaquinas.join(','));
    const resposta = await fetch(`/picos/resumo/${ID_EMPRESA_PICOS}?${parametros.toString()}`, { cache: 'no-store' });
    if (!resposta.ok) throw new Error(await resposta.text());
    return resposta.json();
}

function montarDocumentoRelatorioPicos(resumo, nomesMaquinas, nomeComponente, nomePeriodo) {
    const dataGeracao = new Date().toLocaleString('pt-BR');
    const boxplots = resumo.boxplot || [];
    const linhasBoxplot = boxplots.map(function (item) {
        if (item.quantidade < 4) {
            return `<tr><td>${escaparHtmlPicos(item.nome)}</td><td>${formatarInteiro(item.quantidade)}</td><td colspan="2">Amostra insuficiente para boxplot (mínimo: 4 leituras)</td></tr>`;
        }
        return `<tr><td>${escaparHtmlPicos(item.nome)}</td><td>${formatarInteiro(item.quantidade)}</td><td>${formatarDecimal(item.q1)} / ${formatarDecimal(item.mediana)} / ${formatarDecimal(item.q3)} ${escaparHtmlPicos(item.unidadeMedida)}</td><td>${formatarInteiro(item.outliers.length)}</td></tr>`;
    }).join('') || '<tr><td colspan="4">Sem amostras suficientes no período.</td></tr>';
    const analise = gerarAnaliseBoxplot(boxplots, resumo.componente, resumo.nomeComponente);
    const linhasMaquinas = resumo.maquinas.length ? resumo.maquinas.map(function (item) {
        return `<tr><td>${escaparHtmlPicos(item.nome)}</td><td>${formatarInteiro(item.quantidade)}</td><td>${formatarInteiro(item.criticos)}</td></tr>`;
    }).join('') : '<tr><td colspan="3">Nenhuma ocorrência no período.</td></tr>';
    return `<!DOCTYPE html><html lang="pt-br"><head><meta charset="UTF-8"><title>Relatório MonFire - Momentos de estresse</title>
<style>body{font:14px Arial,sans-serif;color:#172033;margin:36px auto;max-width:900px;padding:0 24px}h1,h2{color:#1d293d}h2{margin:28px 0 10px;font-size:18px}p{color:#62748e}.filtros{padding:14px;background:#eef1f5;border-radius:8px;line-height:1.8}.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:18px}.kpi{padding:14px;border:1px solid #d9e0e9;border-radius:8px}.kpi strong{display:block;font-size:22px;color:#1d293d;margin-bottom:5px}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:10px;border-bottom:1px solid #d9e0e9}th{color:#62748e}@media print{body{margin:0 auto;padding:0}.nao-imprimir{display:none}}</style>
</head><body><h1>MonFire | Momentos de maior estresse</h1><p>Relatório gerado em ${escaparHtmlPicos(dataGeracao)}</p>
<div class="filtros"><strong>Máquinas:</strong> ${escaparHtmlPicos(nomesMaquinas)}<br><strong>Métrica:</strong> ${escaparHtmlPicos(nomeComponente)}<br><strong>Período:</strong> ${escaparHtmlPicos(nomePeriodo)}</div>
<section class="kpis"><div class="kpi"><strong>${formatarInteiro(resumo.kpis.leiturasForaNormal)}</strong>Leituras em atenção ou críticas</div><div class="kpi"><strong>${formatarInteiro(resumo.kpis.leiturasCriticas)}</strong>Leituras críticas</div><div class="kpi"><strong>${escaparHtmlPicos(resumo.kpis.horarioMaisCritico)}</strong>Faixa horária mais crítica</div><div class="kpi"><strong>${formatarInteiro(resumo.kpis.maquinasAfetadas)}</strong>Máquinas afetadas</div></section>
<h2>Distribuição das leituras</h2><p>${escaparHtmlPicos(analise)}</p><table><thead><tr><th>Máquina</th><th>Amostras</th><th>Q1 / mediana / Q3</th><th>Atípicos</th></tr></thead><tbody>${linhasBoxplot}</tbody></table>
<h2>Máquinas com mais ocorrências</h2><table><thead><tr><th>Máquina</th><th>Ocorrências</th><th>Críticas</th></tr></thead><tbody>${linhasMaquinas}</tbody></table><button class="nao-imprimir" onclick="window.print()">Imprimir / Salvar como PDF</button></body></html>`;
}

function escaparHtmlPicos(valor) {
    return String(valor == null ? '' : valor).replace(/[&<>"']/g, function (caractere) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[caractere];
    });
}

async function carregarDashboardPicos() {
    const status = document.getElementById('statusPicos');
    if (!Number.isInteger(ID_EMPRESA_PICOS) || ID_EMPRESA_PICOS <= 0) {
        status.textContent = 'Não foi possível identificar a empresa do usuário.';
        return;
    }
    const selecao = obterSelecaoMaquinas('filtroMaquina');
    if (Array.isArray(selecao) && selecao.length === 0) return;
    status.textContent = 'Analisando os momentos de maior estresse...';
    try {
        const resumo = await buscarResumoPicos({
            dias: document.getElementById('filtroPeriodo').value,
            codigo: document.getElementById('filtroComponente').value,
            idMaquinas: selecao
        });
        atualizarKpisPicos(resumo.kpis);
        atualizarRespostasPicos(resumo);
        desenharMapaCalor(resumo.mapaCalor);
        desenharBoxplot(resumo.boxplot, resumo.componente, resumo.nomeComponente);
        status.textContent = resumo.kpis.leiturasForaNormal === 0
            ? 'Nenhuma leitura da métrica selecionada atingiu os limites no período.' : '';
    } catch (erro) {
        status.textContent = erro.message || 'Não foi possível carregar a análise de picos.';
        document.getElementById('estadoBoxplotPicos').textContent = 'Não foi possível carregar a distribuição.';
    }
}

function atualizarRespostasPicos(resumo) {
    const maiorMomento = resumo.mapaCalor.reduce(function (maior, item) {
        return !maior || item.quantidade > maior.quantidade ? item : maior;
    }, null);
    document.getElementById('respostaQuando').textContent = maiorMomento
        ? `${DIAS_SEMANA[maiorMomento.diaSemana]}, entre ${String(maiorMomento.hora).padStart(2, '0')}h e ${String((maiorMomento.hora + 1) % 24).padStart(2, '0')}h, concentra ${formatarInteiro(maiorMomento.quantidade)} leituras fora do normal.`
        : 'Ainda não existem ocorrências suficientes para identificar uma janela de maior risco.';
    const maquinaPrioritaria = resumo.maquinas[0];
    document.getElementById('respostaMaquina').textContent = maquinaPrioritaria
        ? `${maquinaPrioritaria.nome} teve ${formatarInteiro(maquinaPrioritaria.quantidade)} leituras fora do normal, sendo ${formatarInteiro(maquinaPrioritaria.criticos)} críticas.`
        : 'Nenhuma máquina atingiu os limites no período selecionado.';
    document.getElementById('respostaOperacional').textContent = gerarAnaliseBoxplot(
        resumo.boxplot, resumo.componente, resumo.nomeComponente
    );
    document.getElementById('respostaTendencia').textContent = calcularTendencia(resumo.serieDiaria);
}

function gerarAnaliseBoxplot(boxplots, codigo, nomeMetrica) {
    const amostras = boxplots.filter(function (item) { return item.quantidade >= 4; });
    if (!amostras.length) return `Ainda não há pelo menos quatro leituras de ${nomeMetrica || 'métrica'} por máquina para comparar a distribuição.`;
    const direcao = METRICAS_PICOS[codigo] ? METRICAS_PICOS[codigo].direcao : 'alto';
    const preocupantes = amostras.filter(function (item) {
        const limites = obterLimitesEfetivos(item, direcao);
        if (direcao === 'baixo') {
            return item.mediana <= limites.critico || item.mediana <= limites.atencao;
        }
        return item.mediana >= limites.critico || item.mediana >= limites.atencao;
    });
    const maisVariavel = amostras.reduce(function (atual, item) {
        return !atual || item.q3 - item.q1 > atual.q3 - atual.q1 ? item : atual;
    }, null);
    const outliers = amostras.reduce(function (soma, item) { return soma + item.outliers.length; }, 0);
    const unidade = amostras[0].unidadeMedida || '';
    const semLimite = amostras.some(function (item) { return item.limiteAtencao == null || item.limiteCritico == null; });
    if (semLimite) {
        return `${nomeMetrica} tem amostras suficientes para comparar mediana e variação, mas uma ou mais máquinas não possuem os dois limites configurados. ${maisVariavel.nome} apresenta o maior IQR (${formatarDecimal(maisVariavel.q3 - maisVariavel.q1)} ${unidade}).`;
    }
    if (preocupantes.length) {
        const criticas = preocupantes.filter(function (item) {
            const limites = obterLimitesEfetivos(item, direcao);
            return direcao === 'baixo' ? item.mediana <= limites.critico : item.mediana >= limites.critico;
        });
        const nomes = preocupantes.slice(0, 2).map(function (item) { return item.nome; }).join(' e ');
        const nivel = criticas.length ? 'crítico' : 'de atenção';
        return `A mediana de ${nomeMetrica} alcança o limite ${nivel} em ${nomes}, indicando que o comportamento típico já exige acompanhamento. ${maisVariavel.nome} tem a maior variação usual (IQR ${formatarDecimal(maisVariavel.q3 - maisVariavel.q1)} ${unidade}). Há ${outliers} ponto(s) estatisticamente atípico(s); isso não cria alerta automaticamente.`;
    }
    if (outliers) {
        const pontosQueAtingiramLimites = amostras.some(function (item) {
            return item.outliers.some(function (valor) {
                return direcao === 'baixo' ? valor <= item.limiteAtencao : valor >= item.limiteAtencao;
            });
        });
        const leitura = pontosQueAtingiramLimites
            ? 'Alguns desses pontos também cruzam o limite de atenção, então vale investigar se foram episódios reais ou leituras isoladas.'
            : 'Os pontos atípicos não cruzam o limite de atenção configurado.';
        return `As medianas de ${nomeMetrica} não alcançam os limites de Atenção ou Crítico. ${maisVariavel.nome} tem a maior variação usual (IQR ${formatarDecimal(maisVariavel.q3 - maisVariavel.q1)} ${unidade}); foram encontrados ${outliers} ponto(s) fora dos bigodes. ${leitura} Um ponto atípico estatístico não é automaticamente um alerta.`;
    }
    const caudas = amostras.filter(function (item) {
        const limites = obterLimitesEfetivos(item, direcao);
        return direcao === 'baixo' ? item.q1 <= limites.atencao : item.q3 >= limites.atencao;
    });
    const leituraCauda = caudas.length
        ? `Embora as medianas não cruzem os limites, o intervalo central de ${caudas.map(function (item) { return item.nome; }).slice(0, 2).join(' e ')} alcança Atenção.`
        : 'Os intervalos centrais permanecem do lado esperado dos limites.';
    return `${nomeMetrica}: mediana típica entre as máquinas de ${formatarDecimal(medianaGeral(amostras))} ${unidade}; nenhuma mediana alcança os limites. ${maisVariavel.nome} apresenta a maior variação usual (IQR ${formatarDecimal(maisVariavel.q3 - maisVariavel.q1)} ${unidade}). ${leituraCauda} Não foram observados pontos fora dos bigodes.`;
}

function obterLimitesEfetivos(item, direcao) {
    if (direcao === 'baixo') {
        return {
            critico: Math.min(item.limiteAtencao, item.limiteCritico),
            atencao: Math.max(item.limiteAtencao, item.limiteCritico)
        };
    }
    return { atencao: item.limiteAtencao, critico: item.limiteCritico };
}

function medianaGeral(amostras) {
    const valores = amostras.map(function (item) { return item.mediana; }).sort(function (a, b) { return a - b; });
    const meio = Math.floor(valores.length / 2);
    return valores.length % 2 ? valores[meio] : (valores[meio - 1] + valores[meio]) / 2;
}

function calcularTendencia(serie) {
    if (serie.length < 2) return 'Ainda não há histórico suficiente para comparar a evolução do cenário.';
    const metade = Math.floor(serie.length / 2);
    const anterior = serie.slice(0, metade).reduce(function (soma, item) { return soma + Number(item.quantidade || 0); }, 0);
    const recente = serie.slice(metade).reduce(function (soma, item) { return soma + Number(item.quantidade || 0); }, 0);
    if (anterior === 0 && recente === 0) return 'O período permaneceu sem leituras fora do normal.';
    if (anterior === 0) return 'As ocorrências apareceram apenas na parte mais recente do período; o cenário exige acompanhamento.';
    const variacao = Math.round((recente - anterior) / anterior * 100);
    if (Math.abs(variacao) < 5) return 'O volume de ocorrências permaneceu estável entre as duas metades do período.';
    return variacao > 0 ? `O volume de ocorrências aumentou ${variacao}% na parte mais recente do período.`
        : `O volume de ocorrências caiu ${Math.abs(variacao)}% na parte mais recente do período.`;
}

function atualizarKpisPicos(kpis) {
    document.getElementById('kpiForaNormal').textContent = formatarInteiro(kpis.leiturasForaNormal);
    document.getElementById('kpiCriticas').textContent = formatarInteiro(kpis.leiturasCriticas);
    document.getElementById('kpiHorario').textContent = kpis.horarioMaisCritico;
    document.getElementById('kpiMaquinas').textContent = formatarInteiro(kpis.maquinasAfetadas);
}

function desenharMapaCalor(dados) {
    const mapa = document.getElementById('mapaCalor');
    const porPosicao = new Map();
    const maximo = Math.max(0, ...dados.map(function (item) { return Number(item.quantidade); }));
    dados.forEach(function (item) { porPosicao.set(`${item.diaSemana}-${item.hora}`, item); });
    mapa.replaceChildren();
    mapa.appendChild(criarTextoMapa('', 'mapa-calor-cabecalho'));
    for (let hora = 0; hora < 24; hora++) mapa.appendChild(criarTextoMapa(
        hora % 2 === 0 ? String(hora).padStart(2, '0') + 'h' : '', 'mapa-calor-cabecalho'
    ));
    DIAS_SEMANA.forEach(function (dia, indiceDia) {
        mapa.appendChild(criarTextoMapa(dia, 'mapa-calor-dia'));
        for (let hora = 0; hora < 24; hora++) {
            const item = porPosicao.get(`${indiceDia}-${hora}`) || { quantidade: 0, criticos: 0 };
            const intensidade = maximo ? Number(item.quantidade) / maximo : 0;
            const celula = document.createElement('span');
            const opacidade = item.quantidade ? 0.16 + intensidade * 0.78 : 0.04;
            celula.className = 'mapa-calor-celula';
            celula.tabIndex = 0;
            celula.style.backgroundColor = `rgba(220, 38, 38, ${opacidade.toFixed(2)})`;
            celula.title = `${dia}, ${String(hora).padStart(2, '0')}h: ${item.quantidade} leituras, ${item.criticos} críticas`;
            celula.setAttribute('aria-label', celula.title);
            mapa.appendChild(celula);
        }
    });
}

function criarTextoMapa(texto, classe) {
    const elemento = document.createElement('span');
    elemento.className = classe;
    elemento.textContent = texto;
    return elemento;
}

function desenharBoxplot(dados, codigo, nomeMetrica) {
    const estado = document.getElementById('estadoBoxplotPicos');
    const validas = (dados || []).filter(function (item) { return item.quantidade >= 4; });
    const insuficientes = (dados || []).filter(function (item) { return item.quantidade < 4; });
    if (graficoBoxplot) graficoBoxplot.destroy();
    document.getElementById('analiseBoxplotPicos').replaceChildren();
    if (!validas.length) {
        estado.textContent = dados && dados.length
            ? 'A amostra é insuficiente: cada máquina precisa de pelo menos quatro leituras no período.'
            : 'Não há capturas desta métrica para as máquinas e o período selecionados.';
        return;
    }
    if (!window.ChartBoxPlot) {
        estado.textContent = 'A biblioteca do boxplot não foi carregada. Verifique a conexão com a internet e recarregue a página.';
        return;
    }
    estado.textContent = insuficientes.length
        ? `${insuficientes.length} máquina(s) ocultada(s) por terem menos de quatro leituras.` : '';
    const unidade = validas[0].unidadeMedida || '';
    graficoBoxplot = new Chart(document.getElementById('graficoBoxplot'), {
        type: 'boxplot',
        data: {
            labels: validas.map(function (item) { return item.nome; }),
            datasets: [{
                label: nomeMetrica,
                data: validas.map(function (item) {
                    return {
                        min: item.bigodeInferior,
                        max: item.bigodeSuperior,
                        q1: item.q1,
                        median: item.mediana,
                        q3: item.q3,
                        mean: item.mediana,
                        whiskerMin: item.bigodeInferior,
                        whiskerMax: item.bigodeSuperior,
                        outliers: item.outliers
                    };
                }),
                backgroundColor: 'rgba(51, 68, 95, 0.18)',
                borderColor: CORES_PICOS.navy,
                borderWidth: 2,
                outlierColor: CORES_PICOS.vermelho
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: { callbacks: { label: function (context) {
                    const item = validas[context.dataIndex];
                    return `Q1 ${formatarDecimal(item.q1)} · Mediana ${formatarDecimal(item.mediana)} · Q3 ${formatarDecimal(item.q3)} ${unidade}`;
                } } }
            },
            scales: {
                x: { grid: { display: false } },
                y: { title: { display: true, text: unidade }, grid: { color: 'rgba(29, 41, 61, 0.08)' } }
            }
        }
    });
    desenharAnaliseBoxplot(validas, codigo, nomeMetrica);
}

function desenharAnaliseBoxplot(dados, codigo, nomeMetrica) {
    const painel = document.getElementById('analiseBoxplotPicos');
    painel.replaceChildren();
    dados.forEach(function (item) {
        const bloco = document.createElement('article');
        const titulo = document.createElement('h3');
        const resumo = document.createElement('p');
        const limites = document.createElement('p');
        const iqr = item.q3 - item.q1;
        titulo.textContent = item.nome;
        resumo.textContent = `${formatarInteiro(item.quantidade)} leituras. Mediana ${formatarDecimal(item.mediana)} ${item.unidadeMedida}; metade das leituras ficou entre ${formatarDecimal(item.q1)} e ${formatarDecimal(item.q3)} (IQR ${formatarDecimal(iqr)}).`;
        limites.textContent = item.limiteAtencao == null || item.limiteCritico == null
            ? 'Não há os dois limites configurados para comparação.'
            : `Limites atuais: atenção ${formatarDecimal(item.limiteAtencao)} e crítico ${formatarDecimal(item.limiteCritico)} ${item.unidadeMedida}. ${interpretarLimites(item, codigo)} ${item.outliers.length} ponto(s) fora dos bigodes; são atípicos estatísticos, não alertas automáticos.`;
        bloco.append(titulo, resumo, limites);
        painel.appendChild(bloco);
    });
}

function interpretarLimites(item, codigo) {
    const baixo = METRICAS_PICOS[codigo] && METRICAS_PICOS[codigo].direcao === 'baixo';
    const limites = obterLimitesEfetivos(item, baixo ? 'baixo' : 'alto');
    if (baixo) {
        if (item.mediana <= limites.critico) return 'A mediana alcança o limite crítico: o comportamento típico está abaixo do esperado.';
        if (item.mediana <= limites.atencao) return 'A mediana alcança o limite de atenção; avalie também o quartil inferior.';
        if (item.q1 <= limites.atencao) return 'A mediana está acima dos limites, mas parte das leituras baixas alcança atenção.';
        return 'Mediana e quartil inferior permanecem acima dos limites de rede.';
    }
    if (item.mediana >= limites.critico) return 'A mediana alcança o limite crítico: a carga típica está elevada.';
    if (item.mediana >= limites.atencao) return 'A mediana alcança o limite de atenção; acompanhe a carga típica.';
    if (item.q3 >= limites.atencao) return 'A mediana permanece abaixo, mas parte das leituras altas alcança atenção.';
    return 'Mediana e quartil superior permanecem abaixo dos limites.';
}

function formatarInteiro(valor) { return Number(valor || 0).toLocaleString('pt-BR'); }
function formatarDecimal(valor) { return Number(valor || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 }); }
