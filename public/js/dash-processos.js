const CONFIG_DASH = {
    INTERVALO_ATUALIZACAO_MS: 10000,
    LIMITE_HISTORICO_GRAFICO: 10,
    LIMITE_TABELA_APLICATIVOS: 10,
    LIMIAR_RISCO_ALTO: 60.0,
    LIMIAR_RISCO_MODERADO: 45.0,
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
        mensagemMaquinas: "mensagemMaquinas"
    }
};

let graficoCorrelacao = null;
let timerAtualizacao = null;
let idMaquinaMonitorada = null;

window.addEventListener("DOMContentLoaded", async () => {
    definirTexto(CONFIG_DASH.IDS.limiteRisco, CONFIG_DASH.LIMIAR_RISCO_ALTO);
    await identificarMaquinaCliente();
    await atualizarDashboardProcessos();

    timerAtualizacao = setInterval(
        atualizarDashboardProcessos,
        CONFIG_DASH.INTERVALO_ATUALIZACAO_MS
    );
});

async function identificarMaquinaCliente() {
    const params = new URLSearchParams(window.location.search);
    const idUrl = params.get("idMaquina");
    if (idUrl) {
        idMaquinaMonitorada = idUrl;
        return;
    }

    const idEmpresa = sessionStorage.getItem("ID_EMPRESA");
    if (!idEmpresa) {
        idMaquinaMonitorada = sessionStorage.getItem("ID_MAQUINA") || 2;
        return;
    }

    try {
        const resp = await fetch(`/maquinas/listar/${idEmpresa}`);
        if (!resp.ok) throw new Error("Falha ao buscar máquinas");

        const maquinas = await resp.json();
        if (!Array.isArray(maquinas) || maquinas.length === 0) {
            idMaquinaMonitorada = 2;
            return;
        }

        // Prioriza a máquina cliente ativada (exclui o seed 'Servidor principal' se houver outra)
        const maquinasClientes = maquinas.filter(
            (m) => m.nome !== "Servidor principal" && m.hostname !== "SRV-193-CAD-01"
        );
        const candidatas = maquinasClientes.length > 0 ? maquinasClientes : maquinas;

        // Verifica qual máquina já está enviando processos; se nenhuma enviou ainda, seleciona a mais recente (VM02)
        let escolhida = candidatas[0];
        for (const maq of candidatas) {
            const teste = await fetch(`/medidas/processos/atual/${maq.id}`);
            if (teste.status === 200) {
                escolhida = maq;
                break;
            }
        }

        idMaquinaMonitorada = escolhida.id;
        definirTexto(
            CONFIG_DASH.IDS.mensagemMaquinas,
            `Instância monitorada: ${escolhida.nome} (${escolhida.hostname} - IP ${escolhida.ip})`
        );
    } catch (erro) {
        console.error("Erro ao identificar VM02:", erro);
        idMaquinaMonitorada = sessionStorage.getItem("ID_MAQUINA") || 2;
    }
}

async function atualizarDashboardProcessos() {
    if (!idMaquinaMonitorada) {
        await identificarMaquinaCliente();
    }

    const idMaquina = idMaquinaMonitorada;

    try {
        const [respAtual, respCorrelacao] = await Promise.all([
            fetch(`/medidas/processos/atual/${idMaquina}`),
            fetch(`/medidas/processos/correlacao/${idMaquina}?limite=${CONFIG_DASH.LIMITE_HISTORICO_GRAFICO}`)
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