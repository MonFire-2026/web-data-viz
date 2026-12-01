
const NAVY = '#1d293d';
const VERMELHO = '#dc2626';
const AMBAR = '#e0a100';
const VERDE = '#34836f';
const AZUL = '#3568a8';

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
                label: 'Utilização da CPU',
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

// Utilização por núcleo lógico

const graficoNucleos = new Chart(
    document.getElementById('graficoNucleos'), {

    type: 'bar',

    data: {
        labels: [],

        datasets: [
            {
                label: 'Utilização',
                data: [],
                backgroundColor: [],
                borderRadius: 4,
                barThickness: 16
            }
        ]
    },

    options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,

        scales: {
            x: {
                min: 0,
                max: 100,

                ticks: {
                    callback: valor => valor + '%'
                }
            }
        },

        plugins: {
            legend: {
                display: false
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
                        contexto.raw + '%'
                }
            }
        }
    },

    plugins: [semDados]

});

const ID_EMPRESA_ATUAL = Number(sessionStorage.ID_EMPRESA);
const seletorServidor = document.getElementById('servidor');

// Carregar servidores cadastrados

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

// Limpar visualizações ao trocar de servidor

function limparDadosCpu() {

    document.getElementById('kpiUsoAtual').textContent = '—';

    graficoHistoricoCpu.data.labels = [];

    graficoHistoricoCpu.data.datasets.forEach(dataset => {
        dataset.data = [];
    });

    graficoHistoricoCpu.update();

}

// Consultar capturas reais de CPU

async function atualizarCpu() {

    const idMaquina = Number(seletorServidor.value);

    if (!idMaquina) return;

    try {

        const resposta = await fetch(
            `/medidas/componente/CPU_USO?idEmpresa=${ID_EMPRESA_ATUAL}`,
            { cache: 'no-store' }
        );

        if (!resposta.ok) {
            throw new Error(await resposta.text());
        }

        const capturas = await resposta.json();

        // Evita exibir dados de outro servidor
        if (idMaquina !== Number(seletorServidor.value)) {
            return;
        }

        const dados = capturas
            .filter(captura =>
                Number(captura.idMaquina) === idMaquina
            )
            .sort((a, b) =>
                new Date(b.momento) - new Date(a.momento)
            )
            .slice(0, 30)
            .reverse();

        if (dados.length === 0) {
            limparDadosCpu();
            return;
        }

        const ultimaCaptura = dados[dados.length - 1];

        // KPI de utilização atual

        document.getElementById('kpiUsoAtual').textContent =
            Number(ultimaCaptura.valor).toFixed(1) + '%';

        // Horários do gráfico

        graficoHistoricoCpu.data.labels = dados.map(captura =>
            new Date(captura.momento)
                .toLocaleTimeString('pt-BR')
        );

        // Utilização real da CPU

        graficoHistoricoCpu.data.datasets[0].data =
            dados.map(captura => Number(captura.valor));

        // Limite de atenção

        graficoHistoricoCpu.data.datasets[1].data =
            dados.map(captura =>
                captura.limiteAtencao == null
                    ? null
                    : Number(captura.limiteAtencao)
            );

        // Limite crítico

        graficoHistoricoCpu.data.datasets[2].data =
            dados.map(captura =>
                captura.limiteCritico == null
                    ? null
                    : Number(captura.limiteCritico)
            );

        graficoHistoricoCpu.update('none');

    } catch (erro) {

        console.error('Erro ao consultar CPU:', erro);

    }
}

// Atualizar ao selecionar outro servidor

seletorServidor.addEventListener('change', () => {

    limparDadosCpu();
    atualizarCpu();

});

// Inicialização

carregarServidores();

// Atualização automática a cada 5 segundos

setInterval(atualizarCpu, 5000);

