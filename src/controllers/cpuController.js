
var cpuModel = require("../models/cpuModel");
var https = require("https");
var URL = require("url").URL;

let relatorioCpuEmAndamento = false;
let ultimoRelatorioCpuEnviadoEm = 0;
const INTERVALO_RELATORIO_CPU_MS = 60 * 1000;

const PERIODOS_CPU = {
    "30min": { segundos: 1800, agrupamento: 30 },
    "1h": { segundos: 3600, agrupamento: 60 },
    "24h": { segundos: 86400, agrupamento: 600 },
    "7d": { segundos: 604800, agrupamento: 3600 }
};

const TEXTOS_PERIODO_CPU = {
    "30min": "Últimos 30 minutos",
    "1h": "Última hora",
    "24h": "Últimas 24 horas",
    "7d": "Últimos 7 dias"
};

async function buscarCapturas(req, res) {
    const idMaquina = Number(req.params.idMaquina);
    const idEmpresa = Number(req.query.idEmpresa);

    if (!Number.isInteger(idMaquina) || idMaquina <= 0 ||
        !Number.isInteger(idEmpresa) || idEmpresa <= 0) {
        return res.status(400).send("Informe uma máquina e uma empresa válidas.");
    }

    try {
        const capturas = await cpuModel.buscarCapturas(idMaquina, idEmpresa);
        return res.status(200).json(capturas);
    } catch (erro) {
        console.error("Erro ao buscar capturas de CPU:", erro.message);
        return res.status(500).send("Não foi possível consultar as capturas de CPU.");
    }
}

async function buscarAnalise(req, res) {
    const idMaquina = Number(req.params.idMaquina);
    const idEmpresa = Number(req.query.idEmpresa);
    const periodo = req.query.periodo || "30min";

    if (!Number.isSafeInteger(idMaquina) || idMaquina <= 0 ||
        !Number.isSafeInteger(idEmpresa) || idEmpresa <= 0) {
        return res.status(400).json({ erro: "Máquina ou empresa inválida." });
    }

    const configuracao = PERIODOS_CPU[periodo];
    if (!configuracao) {
        return res.status(400).json({ erro: "Período inválido." });
    }

    try {
        const [resumo, historico, estados] = await Promise.all([
            cpuModel.buscarResumoPeriodo(idMaquina, idEmpresa, configuracao.segundos),
            cpuModel.buscarHistoricoPeriodo(idMaquina, idEmpresa, configuracao.segundos, configuracao.agrupamento),
            cpuModel.buscarTempoEstados(idMaquina, idEmpresa, configuracao.segundos)
        ]);

        const estatisticas = resumo[0];
        const tempos = estados[0];

        return res.status(200).json({
            periodo,
            quantidadeCapturas: estatisticas.quantidadeCapturas,
            media: estatisticas.media,
            pico: estatisticas.pico,
            segundosCriticos: Number(tempos.segundosCriticos),
            estados: {
                normal: Number(tempos.segundosNormais),
                atencao: Number(tempos.segundosAtencao),
                critico: Number(tempos.segundosCriticos)
            },
            historico
        });
    } catch (erro) {
        console.error("Erro ao consultar análise de CPU:", erro.message);
        return res.status(500).json({ erro: "Erro ao consultar análise de CPU." });
    }
}

function montarTextoRelatorioCpu(ultimaCaptura, periodo, resumo, estados) {
    function percentual(valor) {
        if (valor == null || !Number.isFinite(Number(valor))) return "Sem dados";
        return Number(valor).toLocaleString("pt-BR", {
            minimumFractionDigits: 1, maximumFractionDigits: 1
        }) + "%";
    }

    const normal = Number(estados.segundosNormais);
    const atencao = Number(estados.segundosAtencao);
    const critico = Number(estados.segundosCriticos);
    const total = normal + atencao + critico;

    function percentualEstado(segundos) {
        return total > 0 ? percentual((segundos / total) * 100) : "Sem dados";
    }

    return [
        "## Identificacao",
        "Servidor: " + ultimaCaptura.nomeMaquina,
        "Periodo analisado: " + TEXTOS_PERIODO_CPU[periodo],
        "Capturas analisadas: " + resumo.quantidadeCapturas,
        "Ultima captura: " + ultimaCaptura.momento.replace("T", " "),
        "## Utilizacao da CPU",
        "Utilizacao atual: " + percentual(ultimaCaptura.valor),
        "Utilizacao media: " + percentual(resumo.media),
        "Pico de utilizacao: " + percentual(resumo.pico),
        "## Limites configurados",
        "Limite de atencao: " + percentual(ultimaCaptura.limiteAtencao),
        "Limite critico: " + percentual(ultimaCaptura.limiteCritico),
        "## Estados de utilizacao",
        "Tempo monitorado estimado: " + total + " segundos",
        "Estado normal: " + percentualEstado(normal),
        "Estado de atencao: " + percentualEstado(atencao),
        "Estado critico: " + percentualEstado(critico),
        "Tempo critico estimado: " + critico + " segundos",
        "## Geracao",
        "Relatorio gerado em: " + new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })
    ].join("\n");
}

// Geração do PDF no padrão visual do MonFire.
function gerarPdfRelatorioCpu(texto, subtitulo = "Monitoramento preditivo de servidores - relatorio de CPU") {
    function limpar(linha) {
        return String(linha).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
            .replace(/[^\x20-\x7E]/g, "?").replace(/([\\()])/g, "\\$1");
    }

    const comandos = [
        "q", "0.933 0.945 0.961 rg", "0 0 595 842 re f",
        "0.863 0.149 0.149 rg", "0 778 595 64 re f", "Q",
        "BT", "/F2 20 Tf", "1 1 1 rg", "42 813 Td", "(MonFire) Tj",
        "/F1 9 Tf", "0 -19 Td",
        `(${subtitulo}) Tj`, "ET"
    ];
    let y = 748;
    const x = 40;

    texto.split("\n").forEach(function (linha) {
        if (!linha) { y -= 8; return; }

        if (linha.indexOf("## ") === 0) {
            comandos.push("q", "0.114 0.161 0.239 rg", `${x} ${y - 4} 515 22 re f`, "Q");
            comandos.push("BT", "/F2 10 Tf", "1 1 1 rg", `${x + 10} ${y + 2} Td`,
                `(${limpar(linha.slice(3).toUpperCase())}) Tj`, "ET");
            y -= 30;
            return;
        }

        const separador = linha.indexOf(": ");
        const rotulo = separador >= 0 ? linha.slice(0, separador) : linha;
        const valor = separador >= 0 ? linha.slice(separador + 2) : "";

        comandos.push("q", "1 1 1 rg", `${x} ${y - 4} 515 22 re f`,
            "0.863 0.149 0.149 rg", `${x} ${y - 4} 4 22 re f`, "Q");
        comandos.push("BT", "/F1 10 Tf", "0.09 0.125 0.2 rg", `${x + 12} ${y + 2} Td`,
            `(${limpar(rotulo)}) Tj`, "ET");

        if (valor) {
            comandos.push("BT", "/F2 10 Tf", "0.09 0.125 0.2 rg", `1 0 0 1 385 ${y + 2} Tm`,
                `(${limpar(valor)}) Tj`, "ET");
        }
        y -= 25;
    });

    const conteudo = comandos.join("\n");
    const objetos = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>",
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
        `<< /Length ${Buffer.byteLength(conteudo, "ascii")} >>\nstream\n${conteudo}\nendstream`
    ];
    const partes = [Buffer.from("%PDF-1.4\n%MonFire\n", "ascii")];
    const deslocamentos = [0];
    let comprimentoAtual = partes[0].length;

    objetos.forEach(function (objeto, indice) {
        const corpo = Buffer.from(objeto, "ascii");
        const inicio = Buffer.from(`${indice + 1} 0 obj\n`, "ascii");
        const fim = Buffer.from("\nendobj\n", "ascii");
        deslocamentos.push(comprimentoAtual);
        partes.push(inicio, corpo, fim);
        comprimentoAtual += inicio.length + corpo.length + fim.length;
    });

    const xref = comprimentoAtual;
    let tabela = `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
    deslocamentos.slice(1).forEach(function (offset) {
        tabela += String(offset).padStart(10, "0") + " 00000 n \n";
    });
    tabela += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    partes.push(Buffer.from(tabela, "ascii"));
    return Buffer.concat(partes);
}

function slackApi(caminho, token, dados, formulario) {
    return new Promise(function (resolve, reject) {
        const corpo = formulario ? new URLSearchParams(dados).toString() : JSON.stringify(dados);
        const requisicao = https.request({
            hostname: "slack.com", port: 443, path: "/api/" + caminho, method: "POST",
            headers: {
                "Content-Type": formulario ? "application/x-www-form-urlencoded" : "application/json; charset=utf-8",
                "Content-Length": Buffer.byteLength(corpo),
                "Authorization": "Bearer " + token
            }
        }, function (resposta) {
            let corpoResposta = "";
            resposta.setEncoding("utf8");
            resposta.on("data", function (parte) { corpoResposta += parte; });
            resposta.on("end", function () {
                let resultado;
                try { resultado = JSON.parse(corpoResposta); }
                catch (erro) { resultado = null; }
                if (resposta.statusCode === 200 && resultado && resultado.ok) return resolve(resultado);
                const codigoErro = resultado && resultado.error ? resultado.error : "HTTP " + resposta.statusCode;
                reject(new Error("Slack " + caminho + ": " + codigoErro));
            });
        });
        requisicao.setTimeout(15000, function () {
            requisicao.destroy(new Error("Tempo esgotado ao conectar ao Slack."));
        });
        requisicao.on("error", function (erro) { reject(erro); });
        requisicao.end(corpo);
    });
}

async function enviarPdfSlack(token, canalId, nomeArquivo, pdf, comentario) {
    const ticket = await slackApi("files.getUploadURLExternal", token, {
        filename: nomeArquivo, length: String(pdf.length)
    }, true);

    const destino = new URL(ticket.upload_url);
    if (destino.protocol !== "https:" || destino.hostname !== "files.slack.com") {
        throw new Error("Destino de upload do Slack inválido.");
    }

    await new Promise(function (resolve, reject) {
        const requisicao = https.request({
            hostname: destino.hostname, port: 443, path: destino.pathname + destino.search,
            method: "POST", headers: { "Content-Type": "application/pdf", "Content-Length": pdf.length }
        }, function (resposta) {
            resposta.resume();
            resposta.on("end", function () {
                if (resposta.statusCode >= 200 && resposta.statusCode < 300) return resolve();
                reject(new Error("Upload do PDF recusado pelo Slack (HTTP " + resposta.statusCode + ")."));
            });
        });
        requisicao.setTimeout(15000, function () {
            requisicao.destroy(new Error("Tempo esgotado ao enviar o PDF ao Slack."));
        });
        requisicao.on("error", function (erro) { reject(erro); });
        requisicao.end(pdf);
    });

    return slackApi("files.completeUploadExternal", token, {
        files: [{ id: ticket.file_id, title: nomeArquivo }],
        channel_id: canalId, initial_comment: comentario
    }, false);
}

async function enviarRelatorioCpu(req, res) {
    const idMaquina = Number(req.params.idMaquina);
    const idEmpresa = Number(req.query.idEmpresa);
    const periodo = req.query.periodo;

    if (!Number.isSafeInteger(idMaquina) || idMaquina <= 0 ||
        !Number.isSafeInteger(idEmpresa) || idEmpresa <= 0) {
        return res.status(400).json({ 
            mensagem: "Máquina ou empresa inválida." });
    }
    if (typeof periodo !== "string" || !Object.hasOwn(PERIODOS_CPU, periodo)) {
        return res.status(400).json({ 
            mensagem: "Período inválido." });
    }

    const configuracao = PERIODOS_CPU[periodo];
    const slackToken = process.env.SLACK_BOT_TOKEN;
    const slackCanalId = process.env.SLACK_RELATORIO_CHANNEL_ID;

    if (!slackToken || !slackCanalId) {
        return res.status(503).json({ 
            mensagem: "Configure SLACK_BOT_TOKEN e SLACK_RELATORIO_CHANNEL_ID no servidor." });
    }
    if (relatorioCpuEmAndamento) {
        return res.status(429).json({ 
            mensagem: "Já existe um relatório de CPU sendo enviado." });
    }

    const tempoRestante = INTERVALO_RELATORIO_CPU_MS - (Date.now() - ultimoRelatorioCpuEnviadoEm);
    if (tempoRestante > 0) {
        return res.status(429).json({
            
            mensagem: "Aguarde " + Math.ceil(tempoRestante / 1000) + " segundos antes de enviar outro relatório."
        });
    }

    relatorioCpuEmAndamento = true;
    try {
        const [capturas, resumo, estados] = await Promise.all([
            cpuModel.buscarCapturas(idMaquina, idEmpresa),
            cpuModel.buscarResumoPeriodo(idMaquina, idEmpresa, configuracao.segundos),
            cpuModel.buscarTempoEstados(idMaquina, idEmpresa, configuracao.segundos)
        ]);

        if (!capturas.length || !resumo.length || Number(resumo[0].quantidadeCapturas) === 0) {
            return res.status(404).json({ 

                mensagem: "Não há capturas de CPU no período selecionado." });
        }

        const ultimaCaptura = capturas[0];
        const texto = montarTextoRelatorioCpu(ultimaCaptura, periodo, resumo[0], estados[0]);
        const pdf = gerarPdfRelatorioCpu(texto);
        const nomeSeguro = String(ultimaCaptura.nomeMaquina).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-zA-Z0-9_-]+/g, "-").slice(0, 50) || "servidor";
        const nomeArquivo = `relatorio-cpu-${nomeSeguro}-${Date.now()}.pdf`;

        await enviarPdfSlack(slackToken, slackCanalId, nomeArquivo, pdf,
            `Relatório PDF de CPU da máquina ${idMaquina} (${TEXTOS_PERIODO_CPU[periodo]}).`);
        ultimoRelatorioCpuEnviadoEm = Date.now();
        return res.status(200).json({ 
            mensagem: "Relatório PDF de CPU enviado ao Slack." });
    } catch (erro) {
        console.error("Erro ao gerar ou enviar relatório de CPU:", erro.message);
        return res.status(502).json({ 
            mensagem: "Não foi possível gerar ou enviar o relatório de CPU ao Slack." });
    } finally {
        relatorioCpuEmAndamento = false;
    }
}

module.exports = { 
    buscarCapturas,
    buscarAnalise,
    enviarRelatorioCpu,
    gerarPdfRelatorioCpu,
    enviarPdfSlack
};
