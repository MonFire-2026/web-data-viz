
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
