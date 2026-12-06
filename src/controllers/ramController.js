// src/controllers/ramController.js
var ramModel = require("../models/ramModel");
var https = require("https");
var URL = require("url").URL;
var relatorioRamEmAndamento = false;
var ultimoRelatorioRamEnviadoEm = 0;
var INTERVALO_MINIMO_RELATORIO_RAM_MS = 60 * 1000;

var TEXTOS_PERIODO_RAM = {
    "24h": "últimas 24 horas",
    "7d": "últimos 7 dias",
    "30d": "últimos 30 dias"
};

function lerIdEmpresa(req, res) {
    var id = Number(req.params.idEmpresa);
    if (!Number.isInteger(id) || id <= 0) {
        res.status(400).send("idEmpresa inválido.");
        return null;
    }
    return id;
}

function lerIdMaquina(req, res) {
    var id = Number(req.params.idMaquina);
    if (!Number.isInteger(id) || id <= 0) {
        res.status(400).send("idMaquina inválido.");
        return null;
    }
    return id;
}

function arredondar(valor) {
    return valor === null || valor === undefined ? 0 : Number(Number(valor).toFixed(6));
}

function montarDadosResumo(linhas) {
    var porCodigo = {};
    linhas.forEach(function (l) { porCodigo[l.codigo] = l; });

    var ram = porCodigo.RAM_USO;
    if (!ram || ram.atual === null) {
        return null;
    }

    function campo(codigo, nome) {
        return porCodigo[codigo] ? porCodigo[codigo][nome] : null;
    }

    return {
        nomeMaquina: ram.nomeMaquina,
        resumo: {
            usoAtual: arredondar(ram.atual),
            variacaoUltimaHora: ram.mediaHa1h === null ? 0 : arredondar(ram.atual - ram.mediaHa1h),
            swapEntrada: arredondar(campo("RAM_SWAP_ENTRADA", "media1min")),
            swapSaida: arredondar(campo("RAM_SWAP_SAIDA", "media1min")),
            psiSome: arredondar(campo("RAM_PSI_SOME", "atual")),
            psiFull: arredondar(campo("RAM_PSI_FULL", "atual"))
        }
    };
}

// GET /ram/resumo/:idEmpresa/:idMaquina
async function resumo(req, res) {
    var idEmpresa = lerIdEmpresa(req, res);
    if (idEmpresa === null) return;
    var idMaquina = lerIdMaquina(req, res);
    if (idMaquina === null) return;

    try {
        var linhas = await ramModel.buscarResumo(idEmpresa, idMaquina);
        var dados = montarDadosResumo(linhas);

        if (!dados) {
            return res.status(404).send("Ainda não há capturas de memória RAM para esta máquina.");
        }

        res.json(dados.resumo);
    } catch (erro) {
        console.error("Erro ao buscar resumo da RAM:", erro.sqlMessage || erro);
        res.status(500).send("Erro ao buscar os dados de memória RAM.");
    }
}

// GET /ram/evolucao/:idEmpresa/:idMaquina/:periodo   (24h | 7d | 30d)
async function evolucao(req, res) {
    var idEmpresa = lerIdEmpresa(req, res);
    if (idEmpresa === null) return;
    var idMaquina = lerIdMaquina(req, res);
    if (idMaquina === null) return;

    if (!ramModel.PERIODOS[req.params.periodo]) {
        return res.status(400).send("Período inválido. Use 24h, 7d ou 30d.");
    }

    try {
        var linhas = await ramModel.buscarEvolucao(idEmpresa, idMaquina, req.params.periodo);
        res.json(linhas.map(function (l) {
            return { instante: l.instante, valor: Number(l.valor) };
        }));
    } catch (erro) {
        console.error("Erro ao buscar evolução da RAM:", erro.sqlMessage || erro);
        res.status(500).send("Erro ao buscar a evolução do consumo.");
    }
}

function formatarNumero(valor, casas) {
    return Number(valor || 0).toLocaleString("pt-BR", {
        minimumFractionDigits: casas,
        maximumFractionDigits: casas
    });
}

function formatarDataHora(data) {
    return new Intl.DateTimeFormat("pt-BR", {
        timeZone: "America/Sao_Paulo",
        dateStyle: "short",
        timeStyle: "medium"
    }).format(data);
}

function classificarEstadoRam(usoAtual) {
    if (usoAtual >= 85) return "Critico";
    if (usoAtual >= 70) return "Atencao";
    return "Normal";
}

function montarTextoRelatorioRam(nomeMaquina, periodo, dadosResumo, evolucaoRam) {
    var valores = evolucaoRam.map(function (ponto) { return Number(ponto.valor); })
        .filter(function (valor) { return Number.isFinite(valor); });
    var mediaPeriodo = valores.length
        ? valores.reduce(function (soma, valor) { return soma + valor; }, 0) / valores.length
        : null;
    var picoPeriodo = valores.length ? Math.max.apply(null, valores) : null;
    var minimoPeriodo = valores.length ? Math.min.apply(null, valores) : null;
    var sinalVariacao = dadosResumo.variacaoUltimaHora > 0 ? "+" : dadosResumo.variacaoUltimaHora < 0 ? "-" : "";
    var ultimaCaptura = evolucaoRam.length
        ? formatarDataHora(new Date(evolucaoRam[evolucaoRam.length - 1].instante))
        : "Sem captura no periodo";

    return [
        "## Identificacao",
        "Maquina: " + nomeMaquina,
        "Periodo analisado: " + (TEXTOS_PERIODO_RAM[periodo] || periodo),
        "Pontos analisados: " + valores.length,
        "Ultimo registro no grafico: " + ultimaCaptura,
        "Estado atual: " + classificarEstadoRam(dadosResumo.usoAtual),
        "## Utilizacao da RAM",
        "Uso atual da RAM: " + formatarNumero(dadosResumo.usoAtual, 1) + "%",
        "Variacao na ultima hora: " + sinalVariacao + formatarNumero(Math.abs(dadosResumo.variacaoUltimaHora), 1) + "%",
        "Media no periodo: " + (mediaPeriodo === null ? "Sem captura" : formatarNumero(mediaPeriodo, 1) + "%"),
        "Pico no periodo: " + (picoPeriodo === null ? "Sem captura" : formatarNumero(picoPeriodo, 1) + "%"),
        "Minimo no periodo: " + (minimoPeriodo === null ? "Sem captura" : formatarNumero(minimoPeriodo, 1) + "%"),
        "## Swap e Pressao de Memoria",
        "Swap entrada (1 min): " + formatarNumero(dadosResumo.swapEntrada, 2) + " MB/s",
        "Swap saida (1 min): " + formatarNumero(dadosResumo.swapSaida, 2) + " MB/s",
        "PSI Some (janela 10s): " + formatarNumero(dadosResumo.psiSome, 2) + "%",
        "PSI Full (janela 10s): " + formatarNumero(dadosResumo.psiFull, 2) + "%",
        "## Geracao",
        "Relatorio gerado em: " + formatarDataHora(new Date())
    ].join("\n");
}

function gerarPdfRelatorioRam(texto) {
    function limpar(linha) {
        return String(linha).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
            .replace(/[^\x20-\x7E]/g, "?").replace(/([\\()])/g, "\\$1");
    }

    var linhas = texto.split("\n");
    var comandos = [
        "q", "0.933 0.945 0.961 rg", "0 0 595 842 re f",
        "0.863 0.149 0.149 rg", "0 778 595 64 re f", "Q",
        "BT", "/F2 20 Tf", "1 1 1 rg", "42 813 Td", "(MonFire) Tj",
        "/F1 9 Tf", "0 -19 Td", "(Monitoramento preditivo de servidores - relatorio de RAM) Tj", "ET"
    ];
    var y = 748;
    var x = 40;

    linhas.forEach(function (linha) {
        if (!linha) { y -= 8; return; }
        if (linha.indexOf("## ") === 0) {
            comandos.push("q", "0.114 0.161 0.239 rg", x + " " + (y - 4) + " 515 22 re f", "Q");
            comandos.push("BT", "/F2 10 Tf", "1 1 1 rg", (x + 10) + " " + (y + 2) + " Td",
                "(" + limpar(linha.slice(3).toUpperCase()) + ") Tj", "ET");
            y -= 30;
            return;
        }
        var separador = linha.indexOf(": ");
        var rotulo = separador >= 0 ? linha.slice(0, separador) : linha;
        var valor = separador >= 0 ? linha.slice(separador + 2) : "";
        comandos.push("q", "1 1 1 rg", x + " " + (y - 4) + " 515 22 re f",
            "0.863 0.149 0.149 rg", x + " " + (y - 4) + " 4 22 re f", "Q");
        comandos.push("BT", "/F1 10 Tf", "0.09 0.125 0.2 rg", (x + 12) + " " + (y + 2) + " Td",
            "(" + limpar(rotulo) + ") Tj", "ET");
        if (valor) {
            comandos.push("BT", "/F2 10 Tf", "0.09 0.125 0.2 rg", "1 0 0 1 385 " + (y + 2) + " Tm",
                "(" + limpar(valor) + ") Tj", "ET");
        }
        y -= 25;
    });

    var conteudo = comandos.join("\n");
    var objetos = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>",
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
        "<< /Length " + Buffer.byteLength(conteudo, "ascii") + " >>\nstream\n" + conteudo + "\nendstream"
    ];
    var partes = [Buffer.from("%PDF-1.4\n%MonFire\n", "ascii")];
    var deslocamentos = [0];
    var comprimentoAtual = partes[0].length;

    objetos.forEach(function (objeto, indice) {
        var corpo = Buffer.from(objeto, "ascii");
        var inicio = Buffer.from((indice + 1) + " 0 obj\n", "ascii");
        var fim = Buffer.from("\nendobj\n", "ascii");
        deslocamentos.push(comprimentoAtual);
        partes.push(inicio, corpo, fim);
        comprimentoAtual += inicio.length + corpo.length + fim.length;
    });

    var xref = comprimentoAtual;
    var tabela = "xref\n0 " + (objetos.length + 1) + "\n0000000000 65535 f \n";
    deslocamentos.slice(1).forEach(function (offset) {
        tabela += String(offset).padStart(10, "0") + " 00000 n \n";
    });
    tabela += "trailer\n<< /Size " + (objetos.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF";
    partes.push(Buffer.from(tabela, "ascii"));
    return Buffer.concat(partes);
}

function slackApi(caminho, token, dados, formulario) {
    return new Promise(function (resolve, reject) {
        var corpo = formulario ? new URLSearchParams(dados).toString() : JSON.stringify(dados);
        var requisicao = https.request({
            hostname: "slack.com",
            port: 443,
            path: "/api/" + caminho,
            method: "POST",
            headers: {
                "Content-Type": formulario ? "application/x-www-form-urlencoded" : "application/json; charset=utf-8",
                "Content-Length": Buffer.byteLength(corpo),
                "Authorization": "Bearer " + token
            }
        }, function (resposta) {
            var corpoResposta = "";
            resposta.setEncoding("utf8");
            resposta.on("data", function (parte) { corpoResposta += parte; });
            resposta.on("end", function () {
                var resultado;
                try {
                    resultado = JSON.parse(corpoResposta);
                } catch (erro) {
                    resultado = null;
                }
                if (resposta.statusCode === 200 && resultado && resultado.ok) return resolve(resultado);
                var codigoErro = resultado && resultado.error ? resultado.error : "HTTP " + resposta.statusCode;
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

function enviarPdfSlack(token, canalId, nomeArquivo, pdf, comentario) {
    return slackApi("files.getUploadURLExternal", token, { filename: nomeArquivo, length: String(pdf.length) }, true)
        .then(function (ticket) {
            var destino = new URL(ticket.upload_url);
            if (destino.protocol !== "https:" || destino.hostname !== "files.slack.com") {
                throw new Error("Destino de upload do Slack inválido.");
            }
            return new Promise(function (resolve, reject) {
                var requisicao = https.request({
                    hostname: destino.hostname,
                    port: 443,
                    path: destino.pathname + destino.search,
                    method: "POST",
                    headers: {
                        "Content-Type": "application/pdf",
                        "Content-Length": pdf.length
                    }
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
            }).then(function () {
                return slackApi("files.completeUploadExternal", token, {
                    files: [{ id: ticket.file_id, title: nomeArquivo }],
                    channel_id: canalId,
                    initial_comment: comentario
                }, false);
            });
        });
}

async function enviarRelatorioSlack(req, res) {
    var idEmpresa = lerIdEmpresa(req, res);
    if (idEmpresa === null) return;
    var idMaquina = lerIdMaquina(req, res);
    if (idMaquina === null) return;

    var periodo = req.params.periodo;
    if (!ramModel.PERIODOS[periodo]) {
        return res.status(400).json({ mensagem: "Período inválido. Use 24h, 7d ou 30d." });
    }

    var slackToken = process.env.SLACK_BOT_TOKEN;
    var slackCanalId = process.env.SLACK_RELATORIO_CHANNEL_ID;
    if (!slackToken || !slackCanalId) {
        return res.status(503).json({
            mensagem: "Configure SLACK_BOT_TOKEN e SLACK_RELATORIO_CHANNEL_ID no servidor."
        });
    }
    if (relatorioRamEmAndamento) {
        return res.status(429).json({ mensagem: "Já existe um relatório de RAM sendo enviado. Aguarde." });
    }

    var tempoRestante = INTERVALO_MINIMO_RELATORIO_RAM_MS - (Date.now() - ultimoRelatorioRamEnviadoEm);
    if (tempoRestante > 0) {
        return res.status(429).json({
            mensagem: "Aguarde " + Math.ceil(tempoRestante / 1000)
                + " segundos antes de enviar outro relatório de RAM."
        });
    }

    relatorioRamEmAndamento = true;
    try {
        var resultados = await Promise.all([
            ramModel.buscarResumo(idEmpresa, idMaquina),
            ramModel.buscarEvolucao(idEmpresa, idMaquina, periodo)
        ]);
        var dados = montarDadosResumo(resultados[0]);
        if (!dados) {
            return res.status(404).json({
                mensagem: "Ainda não há capturas de memória RAM para esta máquina."
            });
        }

        var dadosEvolucao = resultados[1].map(function (ponto) {
            return { instante: ponto.instante, valor: Number(ponto.valor) };
        });
        var nomeSeguro = String(dados.nomeMaquina).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "maquina";
        var nomeArquivo = "relatorio-ram-" + nomeSeguro + "-" + Date.now() + ".pdf";
        var texto = montarTextoRelatorioRam(dados.nomeMaquina, periodo, dados.resumo, dadosEvolucao);
        var pdf = gerarPdfRelatorioRam(texto);

        await enviarPdfSlack(
            slackToken,
            slackCanalId,
            nomeArquivo,
            pdf,
            "Relatório PDF de RAM de " + dados.nomeMaquina + " (" + (TEXTOS_PERIODO_RAM[periodo] || periodo) + ")."
        );
        ultimoRelatorioRamEnviadoEm = Date.now();
        return res.status(200).json({ mensagem: "Relatório PDF de RAM enviado ao Slack." });
    } catch (erro) {
        console.error("Erro ao gerar ou enviar relatório de RAM:", erro.sqlMessage || erro.message || erro);
        return res.status(502).json({
            mensagem: erro.message || "Não foi possível gerar ou enviar o relatório de RAM ao Slack."
        });
    } finally {
        relatorioRamEmAndamento = false;
    }
}

module.exports = { resumo, evolucao, enviarRelatorioSlack };
