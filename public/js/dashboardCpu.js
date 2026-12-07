const NAVY = '#1d293d';
const VERMELHO = '#dc2626';
const AMBAR = '#e0a100';
const VERDE = '#34836f';

// Exibe uma mensagem quando não existem dados.

const semDados = {
    id: 'semDados',

    afterDraw(grafico) {

        const possuiDados = grafico.data.datasets.some(
            conjunto => conjunto.data.length > 0
        );

        if (!possuiDados) {

            const ctx = grafico.ctx;
            const area = grafico.chartArea;

            if (!area) return;

            ctx.save();

            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = '14px Arial';
            ctx.fillStyle = '#62748e';

            ctx.fillText(
                'Aguardando capturas',
                (area.left + area.right) / 2,
                (area.top + area.bottom) / 2
            );

            ctx.restore();
        }
    }
};

// Histórico de utilização da CPU

const graficoHistoricoCpu = new Chart(
    document.getElementById('graficoHistoricoCpu'), {

    type: 'line',

    data: {
        labels: [],

        datasets: [
            {
                label: 'Média por intervalo',
                data: [],
                borderColor: NAVY,
                backgroundColor: 'rgba(53, 104, 168, 0.12)',
                borderWidth: 2,
                fill: true,
                tension: 0.3
            },
            {
                label: 'Limite de atenção',
                data: [],
                borderColor: AMBAR,
                borderDash: [6, 4],
                pointRadius: 0,
                borderWidth: 2
            },
            {
                label: 'Limite crítico',
                data: [],
                borderColor: VERMELHO,
                borderDash: [6, 4],
                pointRadius: 0,
                borderWidth: 2
            },
            {
                label: 'Pico por intervalo',
                data: [],
                borderColor: '#7c3aed',
                borderWidth: 1.5,
                pointRadius: 2,
                tension: 0,
                fill: false
            }
        ]
    },

    options: {
        responsive: true,
        maintainAspectRatio: false,

        scales: {
            y: {
                min: 0,
                max: 100,

                ticks: {
                    callback: valor => valor + '%'
                }
            }
        },

        plugins: {
            legend: {
                position: 'bottom'
            }
        }
    },

    plugins: [semDados]

});

// Distribuição dos estados da CPU

const graficoEstados = new Chart(
    document.getElementById('graficoEstados'), {

    type: 'doughnut',

    data: {
        labels: ['Normal', 'Atenção', 'Crítico'],

        datasets: [
            {
                data: [],

                backgroundColor: [
                    VERDE,
                    AMBAR,
                    VERMELHO
                ],

                borderWidth: 2,
                borderColor: '#ffffff'
            }
        ]
    },

    options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '65%',

        plugins: {
            legend: {
                position: 'bottom'
            },

            tooltip: {
                callbacks: {
                    label: contexto =>
                        contexto.label + ': ' +
                        Number(contexto.raw).toFixed(1) + '%'
                }
            }
        }
    },

    plugins: [semDados]

});


const ID_EMPRESA_ATUAL = Number(sessionStorage.ID_EMPRESA);

const seletorServidor = document.getElementById('servidor');
const botaoRelatorioCpu = document.getElementById('btnRelatorioCpu');
const seletorPeriodo = document.getElementById('periodo');

const kpiUsoAtual = document.getElementById('kpiUsoAtual');
const kpiMedia = document.getElementById('kpiMedia');
const kpiPico = document.getElementById('kpiPico');
const kpiTempoCritico = document.getElementById('kpiTempoCritico');

let enviandoRelatorioCpu = false;
let consultasCpuEmAndamento = 0;
let ultimaRequisicaoCpu = 0;


// Formata valores percentuais das KPIs.
function formatarPercentual(valor) {

    if (valor === null || valor === undefined) {
        return '—';
    }

    const numero = Number(valor);

    if (!Number.isFinite(numero)) {
        return '—';
    }

    return numero.toFixed(1) + '%';
}

function formatarTempoCritico(segundos) {

    if (segundos === null || segundos === undefined) {
        return '—';
    }

    const total = Math.max(0, Math.floor(Number(segundos)));

    if (!Number.isFinite(total)) {
        return '—';
    }

    const dias = Math.floor(total / 86400);
    const horas = Math.floor((total % 86400) / 3600);
    const minutos = Math.floor((total % 3600) / 60);
    const segundosRestantes = total % 60;

    if (dias > 0) {
        return `${dias}d ${horas}h ${minutos}min`;
    }

    if (horas > 0) {
        return `${horas}h ${minutos}min`;
    }

    if (minutos > 0) {
        return `${minutos}min ${segundosRestantes}s`;
    }

    return `${segundosRestantes}s`;
}

function definirTextoCpu(id, texto) {
    document.getElementById(id).textContent = texto;
}

function definirStatusCpu(estado, mensagem) {
    const elemento = document.getElementById(
        'statusMonitoramentoCpu'
    );

    elemento.dataset.estado = estado;
    elemento.textContent = mensagem;
}

function atualizarComplementosCpu(capturas, analise) {

    const ultima = capturas[0];

    const idade = ultima?.segundosDesdeCaptura == null
        ? NaN
        : Number(ultima.segundosDesdeCaptura);

    // Status do monitoramento
    if (!ultima) {

        definirStatusCpu('critico', 'Sem capturas');
        definirTextoCpu('ultimaCapturaCpu', 'Última captura: —');

    } else {

        definirTextoCpu(
            'ultimaCapturaCpu',
            'Última captura: ' +
            ultima.momento.replace('T', ' ') +
            ' (horário do banco)'
        );

        if (!Number.isFinite(idade) || idade < 0) {

            definirStatusCpu('neutro', 'Status indisponível');

        } else if (idade <= 15) {

            definirStatusCpu('normal', 'Capturas atualizadas');

        } else if (idade <= 60) {

            definirStatusCpu('atencao', 'Capturas atrasadas');

        } else {

            definirStatusCpu('critico', 'Sem capturas recentes');
        }
    }

    // Utilização atual
    kpiUsoAtual.textContent =
        ultima && idade >= 0 && idade <= 15
            ? formatarPercentual(ultima.valor)
            : '—';

    // Quantidade de capturas
    const quantidade = Number(analise.quantidadeCapturas || 0);

    definirTextoCpu(
        'quantidadeCapturasCpu',
        quantidade.toLocaleString('pt-BR')
    );

    // Tempo estimado em cada estado
    const normal = Number(analise.estados?.normal || 0);
    const atencao = Number(analise.estados?.atencao || 0);
    const critico = Number(analise.estados?.critico || 0);

    const total = normal + atencao + critico;

    function detalharEstado(segundos) {

        if (total <= 0) return '—';

        const percentual = (segundos / total) * 100;

        return formatarTempoCritico(segundos) +
            ' (' + formatarPercentual(percentual) + ')';
    }

    definirTextoCpu('tempoNormal', detalharEstado(normal));
    definirTextoCpu('tempoAtencao', detalharEstado(atencao));
    definirTextoCpu('tempoCritico', detalharEstado(critico));

    kpiTempoCritico.textContent = total > 0
        ? formatarTempoCritico(critico)
        : '—';

    // Diagnóstico do período selecionado
    let diagnostico;

    if (quantidade === 0) {

        diagnostico =
            'Não existem capturas de CPU no período selecionado.';

    } else if (total <= 0) {

        diagnostico =
            'Não há tempo classificado suficiente para avaliar os estados de utilização.';

    } else if (critico > 0) {

        diagnostico =
            'Foram identificados períodos de utilização crítica, ' +
            'totalizando aproximadamente ' +
            formatarTempoCritico(critico) +
            '. Recomenda-se investigar possíveis gargalos de processamento.';

    } else if (atencao > 0) {

        diagnostico =
            'A CPU apresentou períodos de atenção. ' +
            'Recomenda-se acompanhar a evolução da utilização.';

    } else {

        diagnostico =
            'A CPU permaneceu em estado normal durante ' +
            'o tempo de monitoramento classificado.';
    }

    definirTextoCpu('diagnosticoCpu', diagnostico);
}

// Carregar servidores cadastrados.
async function carregarServidores() {

    try {

        const resposta = await fetch(
            `/maquinas/listar/${ID_EMPRESA_ATUAL}`,
            { cache: 'no-store' }
        );

        if (!resposta.ok) {
            throw new Error(await resposta.text());
        }

        const maquinas = await resposta.json();

        seletorServidor.innerHTML = `
            <option value="" selected disabled>
                Selecione um servidor
            </option>
        `;

        maquinas.forEach(maquina => {

            const opcao = document.createElement('option');

            opcao.value = maquina.id;
            opcao.textContent = maquina.nome;

            seletorServidor.appendChild(opcao);
        });

        seletorServidor.disabled = maquinas.length === 0;

    } catch (erro) {

        console.error('Erro ao carregar servidores:', erro);
    }
}


// Limpar os dados quando a máquina ou período mudar.
function limparDadosCpu() {

    kpiUsoAtual.textContent = '—';
    kpiMedia.textContent = '—';
    kpiPico.textContent = '—';
    kpiTempoCritico.textContent = '—';

    graficoHistoricoCpu.data.labels = [];
    graficoEstados.data.datasets[0].data = [];
    graficoEstados.update();

    graficoHistoricoCpu.data.datasets.forEach(dataset => {
        dataset.data = [];
    });

    graficoHistoricoCpu.update();

    definirStatusCpu('neutro', 'Aguardando consulta');
    definirTextoCpu('ultimaCapturaCpu', 'Última captura: —');
    definirTextoCpu('quantidadeCapturasCpu', '—');
    definirTextoCpu('tempoNormal', '—');
    definirTextoCpu('tempoAtencao', '—');
    definirTextoCpu('tempoCritico', '—');
    definirTextoCpu('diagnosticoCpu', 'Aguardando análise.');
}


// Montar o histórico com os dados do período.
function atualizarHistoricoCpu(historico) {

    const periodo = seletorPeriodo.value;

    graficoHistoricoCpu.data.labels = historico.map(captura => {

        const data = new Date(captura.momento);

        if (periodo === '24h' || periodo === '7d') {
            return data.toLocaleString('pt-BR', {
                day: '2-digit',
                month: '2-digit',
                hour: '2-digit',
                minute: '2-digit'
            });
        }

        return data.toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
        });
    });

    // Utilização média em cada intervalo do gráfico.
    graficoHistoricoCpu.data.datasets[0].data =
        historico.map(captura => Number(captura.valor));

    // Limite de atenção.
    graficoHistoricoCpu.data.datasets[1].data =
        historico.map(captura =>
            captura.limiteAtencao == null
                ? null
                : Number(captura.limiteAtencao)
        );

    // Limite crítico.
    graficoHistoricoCpu.data.datasets[2].data =
        historico.map(captura =>
            captura.limiteCritico == null
                ? null
                : Number(captura.limiteCritico)
        );

    // Pico de utilização em cada intervalo.
    graficoHistoricoCpu.data.datasets[3].data =
        historico.map(captura =>
            captura.pico == null
                ? null
                : Number(captura.pico)
        );
    graficoHistoricoCpu.update('none');
}

function atualizarGraficoEstados(estados) {

    const normal = Number(estados?.normal || 0);
    const atencao = Number(estados?.atencao || 0);
    const critico = Number(estados?.critico || 0);

    const total = normal + atencao + critico;

    if (total <= 0) {
        graficoEstados.data.datasets[0].data = [];
        graficoEstados.update();
        return;
    }

    const percentuais = [
        (normal / total) * 100,
        (atencao / total) * 100,
        (critico / total) * 100
    ];

    graficoEstados.data.datasets[0].data = percentuais;

    graficoEstados.update('none');
}

// Consultar dados reais da CPU.
async function atualizarCpu() {

    const idMaquina = Number(seletorServidor.value);

    if (!idMaquina) return;

    const periodo = seletorPeriodo.value;
    const numeroRequisicao = ++ultimaRequisicaoCpu;

    consultasCpuEmAndamento++;

    try {

        // A consulta antiga continua responsável
        // pelo indicador de utilização atual.
        const urlCapturas =
            `/cpu/capturas/${idMaquina}?idEmpresa=${ID_EMPRESA_ATUAL}`;

        // A nova consulta fornece as estatísticas
        // e o histórico do período selecionado.
        const urlAnalise =
            `/cpu/analise/${idMaquina}?idEmpresa=${ID_EMPRESA_ATUAL}&periodo=${periodo}`;

        const [respostaCapturas, respostaAnalise] =
            await Promise.all([
                fetch(urlCapturas, { cache: 'no-store' }),
                fetch(urlAnalise, { cache: 'no-store' })
            ]);

        if (!respostaCapturas.ok) {
            throw new Error(await respostaCapturas.text());
        }

        if (!respostaAnalise.ok) {
            throw new Error(await respostaAnalise.text());
        }

        const [capturas, analise] = await Promise.all([
            respostaCapturas.json(),
            respostaAnalise.json()
        ]);

        // Ignora respostas que chegaram depois de o usuário
        // trocar a máquina ou o período.
        if (
            numeroRequisicao !== ultimaRequisicaoCpu ||
            idMaquina !== Number(seletorServidor.value) ||
            periodo !== seletorPeriodo.value
        ) {
            return;
        }

        // Indicadores e informações complementares.
        atualizarComplementosCpu(capturas, analise);

        kpiMedia.textContent = formatarPercentual(analise.media);
        kpiPico.textContent = formatarPercentual(analise.pico);

        // Atualização dos gráficos.
        atualizarHistoricoCpu(analise.historico || []);
        atualizarGraficoEstados(analise.estados);

    } catch (erro) {

        if (numeroRequisicao === ultimaRequisicaoCpu) {

            console.error('Erro ao consultar CPU:', erro);

            limparDadosCpu();

            definirStatusCpu('atencao', 'Falha na consulta');

            definirTextoCpu(
                'diagnosticoCpu',
                'Não foi possível consultar os dados de CPU.'
            );
        }
    }

    finally {
        consultasCpuEmAndamento--;
    }
}


// Atualizar ao selecionar outro servidor.
seletorServidor.addEventListener('change', () => {
    ultimaRequisicaoCpu++;
    limparDadosCpu();
    atualizarCpu();
    atualizarBotaoRelatorioCpu();
});


// Atualizar ao mudar o período.
seletorPeriodo.addEventListener('change', () => {
    ultimaRequisicaoCpu++;
    limparDadosCpu();
    atualizarCpu();
});



function atualizarBotaoRelatorioCpu() {
    botaoRelatorioCpu.disabled =
        enviandoRelatorioCpu || !Number(seletorServidor.value);
}

async function enviarRelatorioCpu() {
    const idMaquina = Number(seletorServidor.value);
    const periodo = seletorPeriodo.value;

    if (!idMaquina || enviandoRelatorioCpu) return;

    enviandoRelatorioCpu = true;
    atualizarBotaoRelatorioCpu();
    botaoRelatorioCpu.textContent = 'Enviando relatório...';

    try {
        const url = `/cpu/relatorio/${idMaquina}?idEmpresa=${ID_EMPRESA_ATUAL}&periodo=${encodeURIComponent(periodo)}`;

        const resposta = await fetch(url, { method: 'POST' });
        const resultado = await resposta.json().catch(() => ({}));

        if (!resposta.ok) {
            throw new Error(resultado.mensagem || 'Não foi possível enviar o relatório.');
        }

        alert(resultado.mensagem || 'Relatório enviado ao Slack.');

    } catch (erro) {
        alert(erro.message);

    } finally {
        enviandoRelatorioCpu = false;
        botaoRelatorioCpu.textContent = 'Gerar e enviar relatório';
        atualizarBotaoRelatorioCpu();
    }
}

// Inicialização.
botaoRelatorioCpu.addEventListener('click', enviarRelatorioCpu);
carregarServidores();


// Atualização automática a cada 10 segundos.
setInterval(() => {
    if (consultasCpuEmAndamento === 0) {
        atualizarCpu();
    }
}, 10000);
