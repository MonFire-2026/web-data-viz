const CONFIG_DASH = {
    INTERVALO_ATUALIZACAO_MS: 10000,
    LIMITE_HISTORICO_GRAFICO: 10,
    PERIODO_PADRAO_DIAS: 30,
    LIMITE_TABELA_APLICATIVOS: 10,
    LIMIAR_RISCO_ALTO_PADRAO: 60.0,
    LIMIAR_RISCO_MODERADO_PADRAO: 45.0,
    IDS: {
        kpiTotalProcessos: "kpiTotalProcessos",
        kpiMaiorConsumo: "kpiMaiorConsumo",
        cardRisco: "kpiRisco",
        kpiRiscoNivel: "kpiRiscoNivel",
        limiteRisco: "limiteRisco",
        canvasGrafico: "graficoCorrelacao",
        avisoProcessos: "avisoProcessos",
        tbodyProcessos: "tabelaProcessos",
        faixaAlerta: "faixaAlerta",
        textoAlerta: "textoAlerta",
        mensagemMaquinas: "mensagemMaquinas",
        btnRelatorioSlack: "btnRelatorioSlack",
        statusRelatorio: "statusRelatorio"
    }
};

let graficoCorrelacao = null;
let timerAtualizacao = null;
let idMaquinaMonitorada = null;
let periodoProcessosDias = CONFIG_DASH.PERIODO_PADRAO_DIAS;

window.addEventListener("DOMContentLoaded", async () => {
    definirTexto(CONFIG_DASH.IDS.limiteRisco, CONFIG_DASH.LIMIAR_RISCO_ALTO_PADRAO);

    document.getElementById("seletorMaquinas").addEventListener("change", async (evento) => {
        idMaquinaMonitorada = Number(evento.target.value) || null;
        definirTexto(CONFIG_DASH.IDS.statusRelatorio, "");
        atualizarEstadoBotaoRelatorio();
        atualizarMensagemMaquinaSelecionada();
        await atualizarDashboardProcessos();
    });

    document.getElementById("filtroPeriodoProcessos").addEventListener("change", async (evento) => {
        periodoProcessosDias = Number(evento.target.value);
        definirTexto(CONFIG_DASH.IDS.statusRelatorio, "");
        await atualizarDashboardProcessos();
    });

    const btnRelatorio = document.getElementById(CONFIG_DASH.IDS.btnRelatorioSlack);
    if (btnRelatorio) {
        btnRelatorio.addEventListener("click", enviarRelatorioSlack);
    }

    await identificarMaquinaCliente();
    atualizarEstadoBotaoRelatorio();
    await atualizarDashboardProcessos();

    timerAtualizacao = setInterval(
        atualizarDashboardProcessos,
        CONFIG_DASH.INTERVALO_ATUALIZACAO_MS
    );
});

function atualizarEstadoBotaoRelatorio() {
    const botao = document.getElementById(CONFIG_DASH.IDS.btnRelatorioSlack);
    if (botao) {
        botao.disabled = !idMaquinaMonitorada;
    }
}

async function enviarRelatorioSlack() {
    const botao = document.getElementById(CONFIG_DASH.IDS.btnRelatorioSlack);
    const status = document.getElementById(CONFIG_DASH.IDS.statusRelatorio);

    if (!idMaquinaMonitorada) {
        if (status) status.textContent = "Selecione uma máquina para gerar o relatório.";
        return;
    }

    const idEmpresa = sessionStorage.getItem("ID_EMPRESA") || "";

    if (botao) botao.disabled = true;
    if (status) status.textContent = "Gerando e enviando relatório…";

    try {
        const url = `/medidas/processos/${encodeURIComponent(idMaquinaMonitorada)}/relatorio`
            + `?idEmpresa=${encodeURIComponent(idEmpresa)}&periodo=${encodeURIComponent(periodoProcessosDias)}`;
        const resposta = await fetch(url, { method: "POST" });
        const resultado = await resposta.json().catch(() => ({}));

        if (!resposta.ok) {
            throw new Error(resultado.mensagem || "Não foi possível enviar o relatório.");
        }

        if (status) {
            status.textContent = resultado.mensagem || "Relatório enviado ao Slack.";
        }
    } catch (erro) {
        if (status) {
            status.textContent = erro.message || "Falha ao enviar o relatório ao Slack.";
        }
    } finally {
        if (botao) {
            botao.disabled = idMaquinaMonitorada == null;
        }
    }
}

async function identificarMaquinaCliente() {
    const params = new URLSearchParams(window.location.search);
    const idUrl = params.get("idMaquina");
    const idEmpresa = sessionStorage.getItem("ID_EMPRESA");
    if (!idEmpresa) {
        idMaquinaMonitorada = Number(sessionStorage.getItem("ID_MAQUINA")) || 2;
        return;
    }

    try {
        const resp = await fetch(`/maquinas/listar/${idEmpresa}`);
        if (!resp.ok) throw new Error("Falha ao buscar máquinas");

        const maquinas = (await resp.json()).filter((maquina) => maquina.situacao === "ATIVA");
        if (!Array.isArray(maquinas) || maquinas.length === 0) {
            idMaquinaMonitorada = 2;
            return;
        }

        const seletor = document.getElementById("seletorMaquinas");
        seletor.innerHTML = "";
        maquinas.forEach((maquina) => {
            const opcao = document.createElement("option");
            opcao.value = maquina.id;
            opcao.textContent = maquina.nome;
            opcao.dataset.detalhes = maquina.hostname || maquina.ip
                ? ` (${[maquina.hostname, maquina.ip].filter(Boolean).join(" - ")})`
                : "";
            seletor.appendChild(opcao);
        });

        const maquinaUrl = maquinas.find((maquina) => String(maquina.id) === idUrl);
        if (maquinaUrl) {
            idMaquinaMonitorada = Number(maquinaUrl.id);
            seletor.value = String(maquinaUrl.id);
            atualizarMensagemMaquinaSelecionada();
            return;
        }

        const maquinasClientes = maquinas.filter(
            (m) => m.nome !== "Servidor principal" && m.hostname !== "SRV-193-CAD-01"
        );
        const candidatas = maquinasClientes.length > 0 ? maquinasClientes : maquinas;

        let escolhida = candidatas[0];
        for (const maq of candidatas) {
            const teste = await fetch(`/medidas/processos/atual/${maq.id}`);
            if (teste.status === 200) {
                escolhida = maq;
                break;
            }
        }

        idMaquinaMonitorada = Number(escolhida.id);
        seletor.value = String(escolhida.id);
        atualizarMensagemMaquinaSelecionada();
    } catch (erro) {
        console.error("Erro ao identificar VM02:", erro);
        idMaquinaMonitorada = Number(sessionStorage.getItem("ID_MAQUINA")) || 2;
    }
}

function atualizarMensagemMaquinaSelecionada() {
    const seletor = document.getElementById("seletorMaquinas");
    const maquina = seletor && Array.from(seletor.options).find((opcao) => Number(opcao.value) === Number(idMaquinaMonitorada));
    if (!maquina) return;
    const detalhes = maquina.dataset.detalhes || "";
    definirTexto(CONFIG_DASH.IDS.mensagemMaquinas, `Instância monitorada: ${maquina.textContent}${detalhes}`);
}

async function atualizarDashboardProcessos() {
    if (!idMaquinaMonitorada) {
        await identificarMaquinaCliente();
        atualizarEstadoBotaoRelatorio();
    }

    const idMaquina = idMaquinaMonitorada;

    try {
        const [respAtual, respCorrelacao] = await Promise.all([
            fetch(`/medidas/processos/atual/${idMaquina}`),
            fetch(`/medidas/processos/correlacao/${idMaquina}?limite=${CONFIG_DASH.LIMITE_HISTORICO_GRAFICO}&dias=${periodoProcessosDias}`)
        ]);

        if (respAtual.status === 200) {
            const aplicativos = await respAtual.json();
            if (Array.isArray(aplicativos) && aplicativos.length > 0) {
                renderizarKpisETabela(aplicativos);
            }
        } else if (respAtual.status === 204) {
            renderizarEstadoVazio();
        }

        if (respCorrelacao.status === 200) {
            const historico = await respCorrelacao.json();
            if (Array.isArray(historico) && historico.length > 0) {
                renderizarGraficoCorrelacao([...historico].reverse());
            }
        }
    } catch (erro) {
        console.error("Erro ao carregar dados da Dashboard de Processos:", erro);
    }
}

function aplicarEstiloCardRisco(cardRisco, elRiscoNivel, dataNivel) {
    if (!cardRisco) return;

    cardRisco.setAttribute("data-nivel", dataNivel);
    const rotulo = cardRisco.querySelector(".kpi-rotulo");

    if (dataNivel === "alto") {
        cardRisco.style.backgroundColor = "#b91c1c";
        cardRisco.style.borderColor = "#991b1b";
        if (elRiscoNivel) elRiscoNivel.style.color = "#ffffff";
        if (rotulo) rotulo.style.color = "#fee2e2";
    } else if (dataNivel === "moderado") {
        cardRisco.style.backgroundColor = "#b45309";
        cardRisco.style.borderColor = "#92400e";
        if (elRiscoNivel) elRiscoNivel.style.color = "#ffffff";
        if (rotulo) rotulo.style.color = "#fef3c7";
    } else {
        cardRisco.style.backgroundColor = "";
        cardRisco.style.borderColor = "";
        if (elRiscoNivel) elRiscoNivel.style.color = "";
        if (rotulo) rotulo.style.color = "";
    }
}

function obterLimiaresMaquina(registro) {
    const brutoCritico = registro.limiteCritico ?? registro.limite_critico;
    const brutoAtencao = registro.limiteAtencao ?? registro.limite_atencao;

    const limiarCritico = brutoCritico !== null && brutoCritico !== undefined && !Number.isNaN(Number(brutoCritico))
        ? Number(brutoCritico)
        : CONFIG_DASH.LIMIAR_RISCO_ALTO_PADRAO;

    const limiarAtencao = brutoAtencao !== null && brutoAtencao !== undefined && !Number.isNaN(Number(brutoAtencao))
        ? Number(brutoAtencao)
        : CONFIG_DASH.LIMIAR_RISCO_MODERADO_PADRAO;

    return { limiarAtencao, limiarCritico };
}

function renderizarKpisETabela(aplicativos) {
    const listaOrdenada = [...aplicativos].sort(
        (a, b) => Number(b.memoriaMb) - Number(a.memoriaMb)
    );

    const totalProcessos = listaOrdenada.reduce(
        (acumulador, item) => acumulador + Number(item.qtdInstancias || 1),
        0
    );
    const maiorConsumidor = listaOrdenada[0];
    const usoRamTotalPct = Number(maiorConsumidor.usoRamPct || 0);
    const { limiarAtencao, limiarCritico } = obterLimiaresMaquina(maiorConsumidor);

    definirTexto(CONFIG_DASH.IDS.limiteRisco, limiarCritico);

    const ramTotalProcessosMb = listaOrdenada.reduce(
        (acumulador, item) => acumulador + Number(item.memoriaMb || 0),
        0
    );
    const ramTop3Mb = listaOrdenada
        .slice(0, 3)
        .reduce((acumulador, item) => acumulador + Number(item.memoriaMb || 0), 0);

    const pctTop3SobreUso = ramTotalProcessosMb > 0
        ? (ramTop3Mb / ramTotalProcessosMb) * usoRamTotalPct
        : 0;

    definirTexto(CONFIG_DASH.IDS.kpiTotalProcessos, totalProcessos);
    definirTexto(CONFIG_DASH.IDS.kpiMaiorConsumo, maiorConsumidor.nome);

    const cardRisco = document.getElementById(CONFIG_DASH.IDS.cardRisco);
    const elRiscoNivel = document.getElementById(CONFIG_DASH.IDS.kpiRiscoNivel);

    let nivelRisco = "Baixo";
    let dataNivel = "baixo";

    if (usoRamTotalPct >= limiarCritico || pctTop3SobreUso >= limiarCritico) {
        nivelRisco = "Alto";
        dataNivel = "alto";
    } else if (usoRamTotalPct >= limiarAtencao || pctTop3SobreUso >= limiarAtencao) {
        nivelRisco = "Moderado";
        dataNivel = "moderado";
    }

    if (elRiscoNivel) elRiscoNivel.textContent = nivelRisco;
    aplicarEstiloCardRisco(cardRisco, elRiscoNivel, dataNivel);

    if (maiorConsumidor.dataHora) {
        definirTexto(
            CONFIG_DASH.IDS.avisoProcessos,
            `Última captura registrada em ${maiorConsumidor.dataHora} ` +
            `(Uso total de RAM: ${usoRamTotalPct.toFixed(1)}% | Atenção: ${limiarAtencao}% | Crítico: ${limiarCritico}%).`
        );
    }

    const alertaCriticoAtivo = nivelRisco === "Alto";
    const alertaModeradoAtivo = nivelRisco === "Moderado";
    const tbody = document.getElementById(CONFIG_DASH.IDS.tbodyProcessos);
    const top10Aplicativos = listaOrdenada.slice(0, CONFIG_DASH.LIMITE_TABELA_APLICATIVOS);

    if (tbody) {
        tbody.innerHTML = top10Aplicativos
            .map((app, index) => {
                const destacarLinha = (alertaCriticoAtivo || alertaModeradoAtivo) && index < 3;
                const qtd = Number(app.qtdInstancias || 1);
                const nomeFormatado = qtd > 1
                    ? `${escaparHtml(app.nome)} (${qtd})`
                    : escaparHtml(app.nome);

                return `
                    <tr class="${destacarLinha ? "proc-destaque linha-alerta-top3" : ""}">
                        <td>${nomeFormatado}</td>
                        <td>${escaparHtml(app.status || "Ativo")}</td>
                        <td>${Number(app.memoriaMb || 0).toFixed(1)} MB</td>
                    </tr>
                `;
            })
            .join("");
    }

    const faixaAlerta = document.getElementById(CONFIG_DASH.IDS.faixaAlerta);
    const textoAlerta = document.getElementById(CONFIG_DASH.IDS.textoAlerta);

    if (faixaAlerta) {
        faixaAlerta.hidden = !(alertaCriticoAtivo || alertaModeradoAtivo);
        if (alertaModeradoAtivo) {
            faixaAlerta.style.backgroundColor = "#fef3c7";
            faixaAlerta.style.color = "#92400e";
            faixaAlerta.style.borderColor = "#f59e0b";
        } else {
            faixaAlerta.style.backgroundColor = "";
            faixaAlerta.style.color = "";
            faixaAlerta.style.borderColor = "";
        }
    }

    if (textoAlerta && alertaCriticoAtivo) {
        const percentualExibido = Math.round(pctTop3SobreUso || usoRamTotalPct);
        textoAlerta.textContent =
            `ALERTA CRÍTICO: O uso de RAM atingiu ${usoRamTotalPct.toFixed(1)}% ` +
            `(limite crítico configurado: ${limiarCritico}% | top 3 representam ${percentualExibido}% do uso). ` +
            `Elevado risco de queda ou lentidão do servidor.`;
    } else if (textoAlerta && alertaModeradoAtivo) {
        textoAlerta.textContent =
            `ALERTA DE ATENÇÃO: O uso de RAM atingiu ${usoRamTotalPct.toFixed(1)}% ` +
            `(limite de atenção configurado: ${limiarAtencao}%). Monitore os processos em execução.`;
    }
}

function renderizarEstadoVazio() {
    definirTexto(CONFIG_DASH.IDS.kpiTotalProcessos, "0");
    definirTexto(CONFIG_DASH.IDS.kpiMaiorConsumo, "—");
    definirTexto(CONFIG_DASH.IDS.kpiRiscoNivel, "Baixo");
    definirTexto(CONFIG_DASH.IDS.limiteRisco, CONFIG_DASH.LIMIAR_RISCO_ALTO_PADRAO);

    const cardRisco = document.getElementById(CONFIG_DASH.IDS.cardRisco);
    const elRiscoNivel = document.getElementById(CONFIG_DASH.IDS.kpiRiscoNivel);
    aplicarEstiloCardRisco(cardRisco, elRiscoNivel, "baixo");

    const tbody = document.getElementById(CONFIG_DASH.IDS.tbodyProcessos);
    if (tbody) {
        tbody.innerHTML = `
            <tr>
                <td class="proc-vazio" colspan="3">
                    Aguardando coleta de processos da instância...
                </td>
            </tr>
        `;
    }

    const faixaAlerta = document.getElementById(CONFIG_DASH.IDS.faixaAlerta);
    if (faixaAlerta) faixaAlerta.hidden = true;
}

function renderizarGraficoCorrelacao(historico) {
    const canvas = document.getElementById(CONFIG_DASH.IDS.canvasGrafico);
    if (!canvas) return;

    const labels = historico.map((item) => item.horario);
    const dadosProcessos = historico.map((item) => Number(item.totalProcessos || 0));
    const dadosRam = historico.map((item) => Number(item.usoRamPct || 0));

    if (graficoCorrelacao) {
        graficoCorrelacao.data.labels = labels;
        graficoCorrelacao.data.datasets[0].data = dadosProcessos;
        graficoCorrelacao.data.datasets[1].data = dadosRam;
        graficoCorrelacao.update("none");
        return;
    }

    const ctx = canvas.getContext("2d");
    graficoCorrelacao = new Chart(ctx, {
        type: "line",
        data: {
            labels,
            datasets: [
                {
                    label: "Quantidade de Apps / Processos",
                    data: dadosProcessos,
                    borderColor: "#2b5b84",
                    backgroundColor: "rgba(43, 91, 132, 0.12)",
                    borderWidth: 2.5,
                    tension: 0.35,
                    pointRadius: 3,
                    yAxisID: "yProcessos"
                },
                {
                    label: "Uso de RAM (%)",
                    data: dadosRam,
                    borderColor: "#b91c1c",
                    backgroundColor: "rgba(185, 28, 28, 0.12)",
                    borderWidth: 2.5,
                    tension: 0.35,
                    pointRadius: 3,
                    yAxisID: "yRam"
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {
                mode: "index",
                intersect: false
            },
            plugins: {
                legend: {
                    position: "top",
                    align: "start"
                }
            },
            scales: {
                yProcessos: {
                    type: "linear",
                    position: "left",
                    beginAtZero: true,
                    title: {
                        display: true,
                        text: "Processos Ativos"
                    }
                },
                yRam: {
                    type: "linear",
                    position: "right",
                    min: 0,
                    max: 100,
                    grid: {
                        drawOnChartArea: false
                    },
                    title: {
                        display: true,
                        text: "Uso de RAM (%)"
                    }
                }
            }
        }
    });
}

function definirTexto(idElemento, valor) {
    const elemento = document.getElementById(idElemento);
    if (elemento) {
        elemento.textContent = valor;
    }
}

function escaparHtml(texto) {
    return String(texto)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}