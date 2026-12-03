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
    document.getElementById('filtroPeriodo').addEventListener('change', carregarDashboardPicos);
    document.getElementById('filtroComponente').addEventListener('change', carregarDashboardPicos);
    carregarDashboardPicos();
});

async function carregarDashboardPicos() {
    const status = document.getElementById('statusPicos');

    if (!Number.isInteger(ID_EMPRESA_PICOS) || ID_EMPRESA_PICOS <= 0) {
        status.textContent = 'Não foi possível identificar a empresa do usuário.';
        return;
    }

    const dias = document.getElementById('filtroPeriodo').value;
    const codigo = document.getElementById('filtroComponente').value;
    const parametros = new URLSearchParams({ dias });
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
