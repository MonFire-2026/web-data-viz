const CORES_PICOS = {
    navy: '#1d293d',
    vermelho: '#dc2626',
    vermelhoEscuro: '#a80202',
    ambar: '#e0a100',
    azul: '#3568a8',
    cinza: '#8a94a6'
};

const DIAS_SEMANA = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const ID_EMPRESA_PICOS = Number(sessionStorage.ID_EMPRESA);

let graficoEvolucao;
let graficoComponentes;
let graficoMaquinas;

document.addEventListener('DOMContentLoaded', function () {
    carregarMaquinasPicos();
    document.getElementById('filtroMaquina').addEventListener('change', carregarDashboardPicos);
    document.getElementById('filtroPeriodo').addEventListener('change', carregarDashboardPicos);
    document.getElementById('filtroComponente').addEventListener('change', carregarDashboardPicos);
    document.getElementById('abrirModalRelatorio').addEventListener('click', abrirModalRelatorioPicos);
    document.getElementById('fecharModalRelatorio').addEventListener('click', fecharModalRelatorioPicos);
    document.getElementById('cancelarModalRelatorio').addEventListener('click', fecharModalRelatorioPicos);
    document.getElementById('formRelatorioPicos').addEventListener('submit', gerarRelatorioPicos);
});

async function carregarMaquinasPicos() {
    const seletor = document.getElementById('filtroMaquina');
    const status = document.getElementById('statusPicos');

    if (!Number.isInteger(ID_EMPRESA_PICOS) || ID_EMPRESA_PICOS <= 0) {
        status.textContent = 'Não foi possível identificar a empresa do usuário.';
        return;
    }

    try {
        const resposta = await fetch(`/maquinas/listar/${ID_EMPRESA_PICOS}`, { cache: 'no-store' });
        if (!resposta.ok) throw new Error('Não foi possível carregar a lista de servidores.');

        const maquinas = (await resposta.json()).filter(function (maquina) {
            return maquina.situacao === 'ATIVA';
        });

        maquinas.forEach(function (maquina) {
            [seletor, document.getElementById('relatorioMaquina')].forEach(function (select) {
                const opcao = document.createElement('option');
                opcao.value = maquina.id;
                opcao.textContent = maquina.nome;
                select.appendChild(opcao);
            });
        });

        carregarDashboardPicos();
    } catch (erro) {
        status.textContent = erro.message || 'Não foi possível carregar a lista de servidores.';
    }
}

function abrirModalRelatorioPicos() {
    document.getElementById('relatorioMaquina').value = document.getElementById('filtroMaquina').value;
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

    janelaRelatorio.document.write('<p style="font-family:Arial,sans-serif;padding:24px">Gerando relatório...</p>');
    janelaRelatorio.document.close();

    const idMaquina = document.getElementById('relatorioMaquina').value;
    const codigo = document.getElementById('relatorioComponente').value;
    const dias = document.getElementById('relatorioPeriodo').value;
    const parametros = new URLSearchParams({ idMaquina, dias });
    if (codigo) parametros.set('codigo', codigo);

    try {
        const resposta = await fetch(`/picos/resumo/${ID_EMPRESA_PICOS}?${parametros.toString()}`, {
            cache: 'no-store'
        });
        if (!resposta.ok) throw new Error(await resposta.text());

        const resumo = await resposta.json();
        const nomeMaquina = document.getElementById('relatorioMaquina').selectedOptions[0].textContent;
        const nomeComponente = document.getElementById('relatorioComponente').selectedOptions[0].textContent;
        const nomePeriodo = document.getElementById('relatorioPeriodo').selectedOptions[0].textContent;

        janelaRelatorio.document.open();
        janelaRelatorio.document.write(montarDocumentoRelatorioPicos(
            resumo,
            nomeMaquina,
            nomeComponente,
            nomePeriodo
        ));
        janelaRelatorio.document.close();
        fecharModalRelatorioPicos();
        window.setTimeout(function () { janelaRelatorio.print(); }, 500);
    } catch (erro) {
        janelaRelatorio.close();
        status.textContent = erro.message || 'Não foi possível gerar o relatório.';
    }
}

function montarDocumentoRelatorioPicos(resumo, nomeMaquina, nomeComponente, nomePeriodo) {
    const maiorMomento = resumo.mapaCalor.reduce(function (maior, item) {
        return !maior || Number(item.quantidade) > Number(maior.quantidade) ? item : maior;
    }, null);
    const dataGeracao = new Date().toLocaleString('pt-BR');
    const linhasMaquinas = resumo.maquinas.length
        ? resumo.maquinas.map(function (item) {
            return `<tr><td>${escaparHtmlPicos(item.nome)}</td><td>${formatarInteiro(item.quantidade)}</td><td>${formatarInteiro(item.criticos)}</td></tr>`;
        }).join('')
        : '<tr><td colspan="3">Nenhuma ocorrência no período.</td></tr>';
    const linhasComponentes = resumo.componentes.length
        ? resumo.componentes.map(function (item) {
            return `<tr><td>${escaparHtmlPicos(item.nome)}</td><td>${formatarInteiro(item.quantidade)}</td><td>${formatarInteiro(item.criticos)}</td></tr>`;
        }).join('')
        : '<tr><td colspan="3">Nenhuma ocorrência no período.</td></tr>';
    const horarioPico = maiorMomento
        ? `${DIAS_SEMANA[maiorMomento.diaSemana]}, ${String(maiorMomento.hora).padStart(2, '0')}h–${String((maiorMomento.hora + 1) % 24).padStart(2, '0')}h`
        : 'Sem ocorrências';

    return `<!DOCTYPE html>
<html lang="pt-br"><head><meta charset="UTF-8"><title>Relatório MonFire - Momentos de estresse</title>
<style>
    body{font:14px Arial,sans-serif;color:#172033;margin:36px auto;max-width:900px;padding:0 24px}
    h1{color:#1d293d;margin-bottom:6px}h2{color:#1d293d;margin:28px 0 10px;font-size:18px}
    p{color:#62748e}.filtros{padding:14px;background:#eef1f5;border-radius:8px;line-height:1.8}
    .kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:18px}
    .kpi{padding:14px;border:1px solid #d9e0e9;border-radius:8px}.kpi strong{display:block;font-size:22px;color:#1d293d;margin-bottom:5px}
    table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:10px;border-bottom:1px solid #d9e0e9}th{color:#62748e}
    @media print{body{margin:0 auto;padding:0}.nao-imprimir{display:none}}
</style></head><body>
<h1>MonFire | Momentos de maior estresse</h1>
<p>Relatório gerado em ${escaparHtmlPicos(dataGeracao)}</p>
<div class="filtros"><strong>Servidor:</strong> ${escaparHtmlPicos(nomeMaquina)}<br>
<strong>Componente:</strong> ${escaparHtmlPicos(nomeComponente)}<br>
<strong>Período:</strong> ${escaparHtmlPicos(nomePeriodo)}</div>
<section class="kpis">
    <div class="kpi"><strong>${formatarInteiro(resumo.kpis.leiturasForaNormal)}</strong>Leituras fora do normal</div>
    <div class="kpi"><strong>${formatarInteiro(resumo.kpis.leiturasCriticas)}</strong>Leituras críticas</div>
    <div class="kpi"><strong>${escaparHtmlPicos(resumo.kpis.horarioMaisCritico)}</strong>Faixa horária mais crítica</div>
    <div class="kpi"><strong>${formatarInteiro(resumo.kpis.maquinasAfetadas)}</strong>Máquinas afetadas</div>
</section>
<h2>Máquinas com mais ocorrências</h2>
<table><thead><tr><th>Máquina</th><th>Ocorrências</th><th>Críticas</th></tr></thead><tbody>${linhasMaquinas}</tbody></table>
<h2>Ocorrências por componente</h2>
<table><thead><tr><th>Componente</th><th>Ocorrências</th><th>Críticas</th></tr></thead><tbody>${linhasComponentes}</tbody></table>
<p>Faixa com maior concentração no mapa de calor: ${escaparHtmlPicos(horarioPico)}.</p>
<button class="nao-imprimir" onclick="window.print()">Imprimir / Salvar como PDF</button>
</body></html>`;
}

function escaparHtmlPicos(valor) {
    return String(valor == null ? '' : valor).replace(/[&<>"']/g, function (caractere) {
        return {
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        }[caractere];
    });
}

async function carregarDashboardPicos() {
    const status = document.getElementById('statusPicos');

    if (!Number.isInteger(ID_EMPRESA_PICOS) || ID_EMPRESA_PICOS <= 0) {
        status.textContent = 'Não foi possível identificar a empresa do usuário.';
        return;
    }

    const dias = document.getElementById('filtroPeriodo').value;
    const idMaquina = document.getElementById('filtroMaquina').value;
    const codigo = document.getElementById('filtroComponente').value;
    const parametros = new URLSearchParams({ dias, idMaquina });
    if (codigo) parametros.set('codigo', codigo);

    status.textContent = 'Analisando os momentos de maior estresse...';

    try {
        const resposta = await fetch(
            `/picos/resumo/${ID_EMPRESA_PICOS}?${parametros.toString()}`,
            { cache: 'no-store' }
        );

        if (!resposta.ok) throw new Error(await resposta.text());

        const resumo = await resposta.json();
        atualizarKpisPicos(resumo.kpis);
        atualizarRespostasPicos(resumo);
        desenharMapaCalor(resumo.mapaCalor);
        plotarEvolucao(resumo.serieDiaria);
        plotarComponentesPicos(resumo.componentes);
        plotarMaquinasPicos(resumo.maquinas);

        status.textContent = resumo.kpis.leiturasForaNormal === 0
            ? 'Nenhuma leitura atingiu os limites no período selecionado.'
            : '';
    } catch (erro) {
        status.textContent = erro.message || 'Não foi possível carregar a análise de picos.';
    }
}

function atualizarRespostasPicos(resumo) {
    const maiorMomento = resumo.mapaCalor.reduce(function (maior, item) {
        return !maior || item.quantidade > maior.quantidade ? item : maior;
    }, null);

    document.getElementById('respostaQuando').textContent = maiorMomento
        ? `${DIAS_SEMANA[maiorMomento.diaSemana]}, entre ${String(maiorMomento.hora).padStart(2, '0')}h e ${String((maiorMomento.hora + 1) % 24).padStart(2, '0')}h, concentra ${formatarInteiro(maiorMomento.quantidade)} leituras fora do normal. Esse é o melhor intervalo para reforçar o acompanhamento.`
        : 'Ainda não existem ocorrências suficientes para identificar uma janela de maior risco.';

    const maquinaPrioritaria = resumo.maquinas[0];
    document.getElementById('respostaMaquina').textContent = maquinaPrioritaria
        ? `${maquinaPrioritaria.nome} ocupa a primeira posição, com ${formatarInteiro(maquinaPrioritaria.quantidade)} leituras fora do normal e ${formatarInteiro(maquinaPrioritaria.criticos)} críticas.`
        : 'Nenhuma máquina atingiu os limites no período selecionado.';

    const componentePrincipal = resumo.componentes[0];
    const totalComponentes = resumo.componentes.reduce(function (soma, item) {
        return soma + Number(item.quantidade || 0);
    }, 0);
    const participacao = componentePrincipal && totalComponentes
        ? Math.round(componentePrincipal.quantidade / totalComponentes * 100)
        : 0;

    document.getElementById('respostaComponente').textContent = componentePrincipal
        ? `${componentePrincipal.nome} representa ${participacao}% das leituras fora do normal. A investigação deve começar por esse recurso.`
        : 'Ainda não há um componente predominante no período.';

    document.getElementById('respostaTendencia').textContent = calcularTendencia(resumo.serieDiaria);
}

function calcularTendencia(serie) {
    if (serie.length < 2) {
        return 'Ainda não há histórico suficiente para comparar a evolução do cenário.';
    }

    const metade = Math.floor(serie.length / 2);
    const anterior = serie.slice(0, metade).reduce(function (soma, item) {
        return soma + Number(item.quantidade || 0);
    }, 0);
    const recente = serie.slice(metade).reduce(function (soma, item) {
        return soma + Number(item.quantidade || 0);
    }, 0);

    if (anterior === 0 && recente === 0) {
        return 'O período permaneceu sem leituras fora do normal.';
    }

    if (anterior === 0) {
        return 'As ocorrências apareceram apenas na parte mais recente do período; o cenário exige acompanhamento.';
    }

    const variacao = Math.round((recente - anterior) / anterior * 100);
    if (Math.abs(variacao) < 5) {
        return 'O volume de ocorrências permaneceu estável entre as duas metades do período.';
    }

    return variacao > 0
        ? `O volume de ocorrências aumentou ${variacao}% na parte mais recente do período.`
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
    const maximo = Math.max(0, ...dados.map(function (item) { return item.quantidade; }));

    dados.forEach(function (item) {
        porPosicao.set(`${item.diaSemana}-${item.hora}`, item);
    });

    mapa.replaceChildren();
    mapa.appendChild(criarTextoMapa('', 'mapa-calor-cabecalho'));

    for (let hora = 0; hora < 24; hora++) {
        mapa.appendChild(criarTextoMapa(
            hora % 2 === 0 ? String(hora).padStart(2, '0') + 'h' : '',
            'mapa-calor-cabecalho'
        ));
    }

    DIAS_SEMANA.forEach(function (dia, indiceDia) {
        mapa.appendChild(criarTextoMapa(dia, 'mapa-calor-dia'));

        for (let hora = 0; hora < 24; hora++) {
            const item = porPosicao.get(`${indiceDia}-${hora}`) || {
                quantidade: 0,
                criticos: 0
            };
            const intensidade = maximo ? item.quantidade / maximo : 0;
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

function plotarEvolucao(dados) {
    if (graficoEvolucao) graficoEvolucao.destroy();

    graficoEvolucao = new Chart(document.getElementById('graficoEvolucao'), {
        type: 'line',
        data: {
            labels: dados.map(function (item) { return formatarData(item.data); }),
            datasets: [
                {
                    label: 'Atenção ou crítico',
                    data: dados.map(function (item) { return item.quantidade; }),
                    borderColor: CORES_PICOS.navy,
                    backgroundColor: 'rgba(29, 41, 61, 0.10)',
                    borderWidth: 2,
                    fill: true,
                    tension: 0.3
                },
                {
                    label: 'Crítico',
                    data: dados.map(function (item) { return item.criticos; }),
                    borderColor: CORES_PICOS.vermelho,
                    backgroundColor: 'rgba(220, 38, 38, 0.08)',
                    borderWidth: 2,
                    tension: 0.3
                }
            ]
        },
        options: opcoesGraficoPicos('Quantidade de leituras')
    });
}

function plotarComponentesPicos(dados) {
    const semDados = dados.length === 0;
    const itens = semDados ? [{ nome: 'Sem ocorrências', quantidade: 1 }] : dados;

    if (graficoComponentes) graficoComponentes.destroy();

    graficoComponentes = new Chart(document.getElementById('graficoComponentesPicos'), {
        type: 'doughnut',
        data: {
            labels: itens.map(function (item) { return item.nome; }),
            datasets: [{
                data: itens.map(function (item) { return item.quantidade; }),
                backgroundColor: semDados
                    ? ['#d9e0e9']
                    : [
                        CORES_PICOS.navy,
                        CORES_PICOS.vermelho,
                        CORES_PICOS.ambar,
                        CORES_PICOS.azul,
                        CORES_PICOS.cinza
                    ],
                borderColor: '#ffffff',
                borderWidth: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '64%',
            plugins: {
                legend: { position: 'bottom', labels: { usePointStyle: true, padding: 16 } },
                tooltip: { enabled: !semDados }
            }
        }
    });
}

function plotarMaquinasPicos(dados) {
    const semDados = dados.length === 0;
    const itens = semDados ? [{ nome: 'Sem ocorrências', quantidade: 0, criticos: 0 }] : dados;

    if (graficoMaquinas) graficoMaquinas.destroy();

    graficoMaquinas = new Chart(document.getElementById('graficoMaquinasPicos'), {
        type: 'bar',
        data: {
            labels: itens.map(function (item) { return item.nome; }),
            datasets: [
                {
                    label: 'Total fora do normal',
                    data: itens.map(function (item) { return item.quantidade; }),
                    backgroundColor: CORES_PICOS.navy,
                    borderRadius: 5
                },
                {
                    label: 'Críticas',
                    data: itens.map(function (item) { return item.criticos; }),
                    backgroundColor: CORES_PICOS.vermelho,
                    borderRadius: 5
                }
            ]
        },
        options: Object.assign(opcoesGraficoPicos('Quantidade de leituras'), {
            indexAxis: 'y'
        })
    });
}

function opcoesGraficoPicos(titulo) {
    return {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { intersect: false, mode: 'index' },
        plugins: {
            legend: { position: 'bottom', labels: { usePointStyle: true, padding: 18 } }
        },
        scales: {
            x: { grid: { color: 'rgba(29, 41, 61, 0.08)' } },
            y: {
                beginAtZero: true,
                ticks: { precision: 0 },
                title: { display: true, text: titulo },
                grid: { color: 'rgba(29, 41, 61, 0.08)' }
            }
        }
    };
}

function formatarInteiro(valor) {
    return Number(valor || 0).toLocaleString('pt-BR');
}

function formatarData(data) {
    return new Date(`${data}T00:00:00`).toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: '2-digit'
    });
}
