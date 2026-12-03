document.addEventListener("DOMContentLoaded", function () {

    // Identificação da empresa e da máquina
    const idEmpresa = window.ID_EMPRESA_ATUAL || 2;

    let idMaquina = null;
    let dadosRede = null;

    let graficoTransferencia = null;
    let graficoComparativo = null;

    // Busca as máquinas cadastradas na empresa
    async function carregarMaquinas() {
        try {
            const resposta = await fetch(`/maquinas/listar/${idEmpresa}`);

            if (!resposta.ok) {
                throw new Error("Erro ao consultar máquinas.");
            }

            const maquinas = (await resposta.json()).filter(function (maquina) {
                return maquina.situacao === "ATIVA";
            });

            // Começa pela máquina que recebeu capturas mais recentemente;
            // podem existir máquinas de demonstração ativas sem dados.
            maquinas.sort(function (a, b) {
                const capturaA = Date.parse(a.ultimaCaptura || "") || 0;
                const capturaB = Date.parse(b.ultimaCaptura || "") || 0;
                return capturaB - capturaA;
            });

            const filtroMaquina = document.getElementById("filtroMaquina");

            filtroMaquina.innerHTML = "";

            maquinas.forEach(maquina => {
                const opcao = document.createElement("option");

                opcao.value = maquina.id;
                opcao.textContent = maquina.nome;

                filtroMaquina.appendChild(opcao);
            });

            if (maquinas.length === 0) {
                document.getElementById("alerta").textContent =
                    "Nenhuma máquina ativa disponível para monitoramento.";
                return false;
            }

            idMaquina = Number(filtroMaquina.value);

            return true;

        } catch (erro) {
            console.error("Erro ao carregar máquinas:", erro);
            return false;
        }
    }

    // Consulta a API de rede da máquina selecionada
    async function buscarCapturas() {
        try {
            const resposta = await fetch(
                `/rede/capturas/${idMaquina}/${idEmpresa}`
            );

            if (!resposta.ok) {
                throw new Error("Erro ao consultar a API de rede.");
            }

            return await resposta.json();

        } catch (erro) {
            console.error("Erro ao buscar dados de rede:", erro);

            document.getElementById("alerta").textContent =
                "Não foi possível carregar os dados da rede.";

            return null;
        }
    }


    // Converte o horário da captura
    function obterData(item) {
        return new Date(item.momento);
    }

    // Converte MB/s para Mbps
    function converterParaMbps(valor) {
        return valor * 8;
    }

    // Formata os volumes em MB e GB
    function formatarVolume(valor) {
        if (!Number.isFinite(valor)) return "--";

        if (valor >= 1024) {
            return (valor / 1024).toFixed(2) + " GB";
        }

        return valor.toFixed(2) + " MB";
    }

    // Formata velocidades em Mbps ou Kbps
function formatarVelocidade(valor) {
    if (!Number.isFinite(valor)) return "--";

    if (valor < 1 && valor > 0) {
        return (valor * 1000).toFixed(2) + " Kbps";
    }

    return valor.toFixed(2) + " Mbps";
}

    // Aplica o filtro de período
    function filtrarPorPeriodo(dados) {
        const periodo = document.getElementById("filtroPeriodo").value;

        let horas;

        if (periodo === "7") {
            horas = 7 * 24;
        } else if (periodo === "30") {
            horas = 30 * 24;
        } else {
            horas = Number(periodo);
        }

        const limite = new Date();

        limite.setHours(limite.getHours() - horas);

        return dados.filter(function (item) {
            return obterData(item) >= limite;
        });
    }

    // Soma as variações válidas do período
    function calcularTotal(dados) {
        return dados.reduce(function (total, item) {
            return total + Number(item.variacao || 0);
        }, 0);
    }

    // Calcula a velocidade média
    function calcularMedia(dados) {
        if (dados.length === 0) return 0;

        const total = dados.reduce(function (soma, item) {
            return soma + Number(item.porSegundo || 0);
        }, 0);

        return total / dados.length;
    }

    // Encontra a maior velocidade registrada
    function calcularPico(dados) {
        if (dados.length === 0) return 0;

        return Math.max(
            ...dados.map(item => Number(item.porSegundo || 0))
        );
    }

    // Atualiza os cards principais
    function atualizarIndicadores(recebidos, enviados) {

    document.getElementById("mediaDownload").textContent =
        formatarVelocidade(
            converterParaMbps(calcularMedia(recebidos))
        );

    document.getElementById("mediaUpload").textContent =
        formatarVelocidade(
            converterParaMbps(calcularMedia(enviados))
        );
}

    // Configurações comuns dos gráficos
    function opcoesGrafico(tituloEixo) {
    return {
        responsive: true,
        maintainAspectRatio: false,

        interaction: {
            intersect: false,
            mode: "index"
        },

        plugins: {
            legend: {
                labels: {
                    color: "#1d293d",
                    font: {
                        weight: "600"
                    }
                }
            }
        },

        scales: {
            x: {
                ticks: {
                    color: "#64748b"
                },
                grid: {
                    color: "rgba(29, 41, 61, 0.08)"
                }
            },

            y: {
                title: {
                    display: true,
                    text: tituloEixo,
                    color: "#64748b"
                },

                ticks: {
                    color: "#64748b"
                },

                grid: {
                    color: "rgba(29, 41, 61, 0.08)"
                }
            }
        }
    };
}

    // Gráfico de velocidade de transferência
    function atualizarGraficoTransferencia(recebidos, enviados) {

        const contexto = document
            .getElementById("graficoTransferencia")
            .getContext("2d");

        if (graficoTransferencia) {
            graficoTransferencia.destroy();
        }

        graficoTransferencia = new Chart(contexto, {
            type: "line",

            data: {
                labels: recebidos.map(item =>
                    obterData(item).toLocaleTimeString("pt-BR", {
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit"
                    })
                ),

                datasets: [
                    {
                        label: "Download",
                        data: recebidos.map(item =>
                            converterParaMbps(Number(item.porSegundo))
                        ),
                        borderColor: "#dc2626",
                        backgroundColor: "rgba(220, 38, 38, 0.12)",
                        fill: true,
                        tension: 0.35
                    },

                    {
                        label: "Upload",
                        data: enviados.map(item =>
                            converterParaMbps(Number(item.porSegundo))
                        ),
                        borderColor: "#1d293d",
                        backgroundColor: "rgba(29, 41, 61, 0.12)",
                        fill: true,
                        tension: 0.35
                    }
                ]
            },

            options: opcoesGrafico("Velocidade (Mbps)")
        });
    }

    // Gráfico comparativo de volume recebido e enviado
    function atualizarGraficoComparativo(recebidos, enviados) {

        const contexto = document
            .getElementById("graficoComparativo")
            .getContext("2d");

        if (graficoComparativo) {
            graficoComparativo.destroy();
        }

        const totalRecebido = calcularTotal(recebidos);
        const totalEnviado = calcularTotal(enviados);

        graficoComparativo = new Chart(contexto, {
            type: "doughnut",

            data: {
                labels: ["Recebido", "Enviado"],

                datasets: [{
                    data: [totalRecebido, totalEnviado],
                    backgroundColor: ["#dc2626", "#1d293d"],
                    borderWidth: 0
                }]
            },

            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: "70%",

                plugins: {
                    legend: {
                        position: "bottom",
                        labels: {
                            color: "#1d293d"
                        }
                    }
                }
            }
        });
    }


    // Atualiza os picos e a variação
    function atualizarPicos(recebidos, enviados) {

        const mediaDownload = calcularMedia(recebidos);
        const mediaUpload = calcularMedia(enviados);

        const picoDownload = calcularPico(recebidos);
        const picoUpload = calcularPico(enviados);

        document.getElementById("picoDownload").textContent =
            formatarVelocidade(converterParaMbps(picoDownload));

        document.getElementById("picoUpload").textContent =
            formatarVelocidade(converterParaMbps(picoUpload));

        const variacao = mediaDownload > 0
            ? ((picoDownload - mediaDownload) / mediaDownload) * 100
            : 0;

        document.getElementById("variacaoRede").textContent =
            variacao.toFixed(1) + "%";
    }

    
    // Atualiza a KPI de saúde da rede
    function atualizarStatus() {

        const historico = dadosRede.historico;

        const estado = document.getElementById("estadoRedeAtual");
        const titulo = document.getElementById("tituloEstadoRede");
        const descricao = document.getElementById("statusAlertaRede");
        const kpi = document.querySelector(".kpi-alerta-destaque");

        // Obtém a captura mais recente de cada métrica
        function obterUltimaCaptura(dados) {

            if (!dados || dados.length === 0) {
                return null;
            }

            return dados.reduce((ultima, atual) => {
                return obterData(atual) > obterData(ultima)
                    ? atual
                    : ultima;
            });
        }

        // Métricas utilizadas na classificação
        const pacotesRecebidos = obterUltimaCaptura(
            historico.pacotesRecebidos
        );

        const pacotesEnviados = obterUltimaCaptura(
            historico.pacotesEnviados
        );

        const errosRecebidos = obterUltimaCaptura(
            historico.errosRecebidos
        );

        const errosEnviados = obterUltimaCaptura(
            historico.errosEnviados
        );

        const descartes = obterUltimaCaptura(
            historico.descartesRecebidos
        );

        const colisoes = obterUltimaCaptura(
            historico.colisoes
        );

        // Verifica se todas as métricas necessárias possuem dados
        const metricas = [
            pacotesRecebidos,
            pacotesEnviados,
            errosRecebidos,
            errosEnviados,
            descartes,
            colisoes
        ];

        const possuiDados = metricas.every(item => item !== null);

        if (!possuiDados) {
            estado.textContent = "—";
            titulo.textContent = "Saúde da Rede";
            descricao.textContent = "Dados insuficientes para classificação";

            kpi.style.background = "#64748b";
            return;
        }

        // Quantidade de pacotes processados na última captura
        const totalPacotes =
            Number(pacotesRecebidos.variacao || 0) +
            Number(pacotesEnviados.variacao || 0);

        // Ocorrências identificadas na última captura
        const totalOcorrencias =
            Number(errosRecebidos.variacao || 0) +
            Number(errosEnviados.variacao || 0) +
            Number(descartes.variacao || 0) +
            Number(colisoes.variacao || 0);

        // Não classifica quando não houve pacotes no intervalo
        if (totalPacotes <= 0) {
            estado.textContent = "—";
            titulo.textContent = "Saúde da Rede";
            descricao.textContent = "Aguardando movimentação de pacotes";

            kpi.style.background = "#64748b";
            return;
        }

        // Calcula a taxa percentual de ocorrências
        const taxaOcorrencias =
            (totalOcorrencias / totalPacotes) * 100;

        const taxaFormatada = taxaOcorrencias.toFixed(2);

        // Classificação da saúde da rede
        if (taxaOcorrencias < 0.1) {

            estado.textContent = "NORMAL";
            titulo.textContent = "Rede Operacional";

            descricao.textContent =
                `Taxa de ocorrências: ${taxaFormatada}%`;
''
            kpi.style.background =
                "linear-gradient(110deg, #087443, #16a765)";

        } else if (taxaOcorrencias <= 1) {

            estado.textContent = "ATENÇÃO";
            titulo.textContent = "Atenção na Rede";

            descricao.textContent =
                `Taxa de ocorrências: ${taxaFormatada}%`;

            kpi.style.background =
                "linear-gradient(110deg, #b7791f, #ecc94b)";

        } else {

            estado.textContent = "CRÍTICO";
            titulo.textContent = "Problemas na Rede";

            descricao.textContent =
                `Taxa de ocorrências: ${taxaFormatada}%`;

            kpi.style.background =
                "linear-gradient(110deg, #b90000, #e31b23)";
        }
    }


        // Atualiza toda a dashboard
    function atualizarDashboard() {

        if (!dadosRede || !dadosRede.historico) {
            console.error("Histórico de rede indisponível.");
            return;
        }

        const historico = dadosRede.historico;

        // Aplica o filtro de período
        const recebidos = filtrarPorPeriodo(
            historico.recebimento || []
        );

        const enviados = filtrarPorPeriodo(
            historico.envio || []
        );

        // Atualiza os indicadores principais
        atualizarIndicadores(recebidos, enviados);

        // Atualiza os gráficos
        atualizarGraficoTransferencia(recebidos, enviados);

        atualizarGraficoComparativo(recebidos, enviados);

        // Atualiza os picos
        atualizarPicos(recebidos, enviados);

        // Atualiza a saúde da rede
        atualizarStatus();
    }
    
    // Carrega os dados da API
    async function carregarDashboard() {

        if (!idEmpresa) {
            console.error("ID da empresa não encontrado.");
            return;
        }

        const maquinasCarregadas = await carregarMaquinas();

        if (!maquinasCarregadas) {
            return;
        }

        dadosRede = await buscarCapturas();

        if (!dadosRede || !dadosRede.historico) {
            return;
        }

        atualizarDashboard();
    }


    // Eventos dos filtros

    document.getElementById("filtroPeriodo")
    .addEventListener("change", atualizarDashboard);

    document.getElementById("filtroMaquina")
    .addEventListener("change", async function () {

        idMaquina = Number(this.value);

        dadosRede = await buscarCapturas();

        if (!dadosRede || !dadosRede.historico) {
            return;
        }

        atualizarDashboard();
    });

    document.getElementById("botaoRelatorioRede").addEventListener("click", async function () {
        const botao = this;
        const status = document.getElementById("statusRelatorioRede");
        if (!idMaquina) {
            status.textContent = "Selecione uma máquina com capturas de rede.";
            return;
        }
        botao.disabled = true;
        status.textContent = "Gerando PDF e enviando ao Slack…";
        const periodo = document.getElementById("filtroPeriodo").value;
        try {
            const resposta = await fetch(
                `/dashboardFelipe/rede/${idMaquina}/relatorio?idEmpresa=${encodeURIComponent(idEmpresa)}&periodo=${encodeURIComponent(periodo)}`,
                { method: "POST" }
            );
            const resultado = await resposta.json().catch(function () { return {}; });
            if (!resposta.ok) throw new Error(resultado.mensagem || "Não foi possível enviar o relatório.");
            status.textContent = resultado.mensagem;
        } catch (erro) {
            status.textContent = erro.message || "Não foi possível enviar o relatório ao Slack.";
        } finally {
            botao.disabled = false;
        }
    });

    carregarDashboard();
});
