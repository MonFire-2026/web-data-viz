var dashboardFelipeModel = require("../models/dashboardFelipeModel");
var redeModel = require("../models/redeModel");
var https = require("https");
var URL = require("url").URL;
var ultimoRelatorioEnviadoEm = 0;
var relatorioEmAndamento = false;
var INTERVALO_MINIMO_RELATORIO_MS = 60 * 1000;
var ultimoRelatorioRedeEnviadoEm = 0;
var relatorioRedeEmAndamento = false;

var PERIODOS_DISCO = {
    "24h": { horas: 24, bucketSegundos: 15 },
    "7d": { horas: 7 * 24, bucketSegundos: 60 * 60 },
    "30d": { horas: 30 * 24, bucketSegundos: 4 * 60 * 60 }
};

function listarMaquinas(req, res) {
    var idEmpresa = Number(req.params.idEmpresa);

    if (!Number.isInteger(idEmpresa) || idEmpresa <= 0) {
        return res.status(400).send("Informe uma empresa válida.");
    }

    dashboardFelipeModel.listarMaquinas(idEmpresa).then(function (resultado) {
        res.status(200).json(resultado);
    }).catch(function (erro) {
        console.error("Erro ao listar servidores da dashboard de disco:", erro.message || erro);
        res.status(500).send("Não foi possível consultar os servidores.");
    });
}

function buscarDisco(req, res) {
    var idMaquina = Number(req.params.idMaquina);
    var idEmpresa = Number(req.query.idEmpresa);
    var periodo = PERIODOS_DISCO[req.query.periodo] ? req.query.periodo : "7d";

    if (
        !Number.isInteger(idMaquina) || idMaquina <= 0
        || !Number.isInteger(idEmpresa) || idEmpresa <= 0
    ) {
        return res.status(400).send("Informe uma máquina e uma empresa válidas.");
    }

    var configuracao = PERIODOS_DISCO[periodo];

    dashboardFelipeModel.buscarResumoDisco(
        idMaquina,
        idEmpresa,
        configuracao.horas,
        configuracao.bucketSegundos
    ).then(function (resultado) {
        var series = {};
        var ultimas = {};

        resultado.series.forEach(function (linha) {
            if (!series[linha.codigo]) series[linha.codigo] = [];
            series[linha.codigo].push({ momento: linha.momento, valor: Number(linha.valor) });
        });

        resultado.ultimas.forEach(function (linha) {
            ultimas[linha.codigo] = { valor: Number(linha.valor), momento: linha.momento };
        });

        var limites = resultado.limites || {};

        res.status(200).json({
            periodo: periodo,
            limites: {
                usoAtencao: limites.usoAtencao === null || limites.usoAtencao === undefined
                    ? null : Number(limites.usoAtencao),
                usoCritico: limites.usoCritico === null || limites.usoCritico === undefined
                    ? null : Number(limites.usoCritico)
            },
            series: series,
            ultimas: ultimas
        });
    }).catch(function (erro) {
        console.error("Erro ao buscar dados do disco:", erro.message || erro);
        res.status(500).send("Não foi possível consultar os dados do disco.");
    });
}

function numeroFormatado(valor, casas) {
    if (valor === null || valor === undefined || !Number.isFinite(Number(valor))) {
        return "Sem captura";
    }
    return Number(valor).toLocaleString("pt-BR", { maximumFractionDigits: casas });
}

function valorAtual(ultimas, codigo) {
    if (!ultimas[codigo]) return null;
    var valor = Number(ultimas[codigo].valor);
    return Number.isFinite(valor) ? valor : null;
}

function escaparSlack(texto) {
    return String(texto).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function enviarMensagemSlack(webhookUrl, texto) {
    return new Promise(function (resolve, reject) {
        var endpoint;
        try {
            endpoint = new URL(webhookUrl);
        } catch (erro) {
            return reject(new Error("SLACK_RELATORIO_WEBHOOK_URL não contém uma URL válida."));
        }

        if (
            endpoint.protocol !== "https:"
            || endpoint.hostname !== "hooks.slack.com"
            || !endpoint.pathname.startsWith("/services/")
        ) {
            return reject(new Error("Configure um Incoming Webhook HTTPS do Slack."));
        }

        var corpo = JSON.stringify({ text: texto });
        var requisicao = https.request({
            hostname: endpoint.hostname,
            port: 443,
            path: endpoint.pathname + endpoint.search,
            method: "POST",
            headers: {
                "Content-Type": "application/json; charset=utf-8",
                "Content-Length": Buffer.byteLength(corpo)
            }
        }, function (resposta) {
            var retorno = "";
            resposta.setEncoding("utf8");
            resposta.on("data", function (parte) { retorno += parte; });
            resposta.on("end", function () {
                if (resposta.statusCode === 200 && retorno.trim() === "ok") return resolve();
                reject(new Error("O Slack recusou o relatório (HTTP " + resposta.statusCode + ")."));
            });
        });

        requisicao.setTimeout(10000, function () {
            requisicao.destroy(new Error("Tempo esgotado ao enviar o relatório ao Slack."));
        });
        requisicao.on("error", function () {
            reject(new Error("Não foi possível conectar ao Slack para enviar o relatório."));
        });
        requisicao.end(corpo);
    });
}

function montarTextoRelatorio(maquina, periodo, resumo) {
    var ultimas = {};
    resumo.ultimas.forEach(function (linha) {
        ultimas[linha.codigo] = { valor: Number(linha.valor), momento: linha.momento };
    });

    var uso = valorAtual(ultimas, "DISCO_USO");
    var total = valorAtual(ultimas, "DISCO_TOTAL");
    var usado = valorAtual(ultimas, "DISCO_EM_USO");
    var livre = valorAtual(ultimas, "DISCO_DISPONIVEL");
    var leitura = valorAtual(ultimas, "DISCO_LEITURA");
    var escrita = valorAtual(ultimas, "DISCO_ESCRITA");
    var serieLatencia = resumo.series.filter(function (linha) {
        return linha.codigo === "DISCO_LATENCIA";
    });
    var latencia = serieLatencia.length
        ? serieLatencia.reduce(function (soma, linha) { return soma + Number(linha.valor); }, 0) / serieLatencia.length
        : valorAtual(ultimas, "DISCO_LATENCIA");

    var limiteAtencao = resumo.limites.usoAtencao;
    var limiteCritico = resumo.limites.usoCritico;

    var periodoTexto = {
        "24h": "últimas 24 horas",
        "7d": "últimos 7 dias",
        "30d": "últimos 30 dias"
    }[periodo];
    var ultimaCaptura = ultimas.DISCO_USO && ultimas.DISCO_USO.momento
        ? ultimas.DISCO_USO.momento.replace("T", " ")
        : "Sem captura";

    return [
        "## Identificacao",
        "Servidor: " + maquina.nome,
        "Periodo analisado: " + periodoTexto,
        "Ultima captura: " + ultimaCaptura,
        "## Capacidade",
        "Uso do disco: " + numeroFormatado(uso, 1) + (uso === null ? "" : "%"),
        "Espaco utilizado: " + numeroFormatado(usado, 1) + " GB",
        "Espaco disponivel: " + numeroFormatado(livre, 1) + " GB",
        "Capacidade total: " + numeroFormatado(total, 1) + " GB",
        "## Desempenho",
        "Leitura: " + numeroFormatado(leitura, 2) + " MB/s",
        "Escrita: " + numeroFormatado(escrita, 2) + " MB/s",
        "Latencia media no periodo: " + numeroFormatado(latencia, 2) + (latencia === null ? "" : " ms"),
        "## Limites configurados",
        "Atencao: " + numeroFormatado(limiteAtencao, 0) + (limiteAtencao === null ? "" : "%"),
        "Critico: " + numeroFormatado(limiteCritico, 0) + (limiteCritico === null ? "" : "%"),
        "## Geracao",
        "Relatorio gerado em: " + new Date().toLocaleString("pt-BR")
    ].join("\n");
}

function gerarPdfRelatorio(texto, subtitulo) {
    function limpar(linha) {
        return String(linha).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
            .replace(/[^\x20-\x7E]/g, "?").replace(/([\\()])/g, "\\$1");
    }
    var linhas = texto.split("\n");
    var comandos = [
        "q", "0.933 0.945 0.961 rg", "0 0 595 842 re f",
        "0.863 0.149 0.149 rg", "0 778 595 64 re f", "Q",
        "BT", "/F2 20 Tf", "1 1 1 rg", "42 813 Td", "(MonFire) Tj",
        "/F1 9 Tf", "0 -19 Td", "(" + limpar(subtitulo || "Monitoramento preditivo de servidores - relatorio de disco") + ") Tj", "ET"
    ];
    var y = 748;
    var x = 40;
    var pagina = 1;
    linhas.forEach(function (linha) {
        if (y < 48) {
            comandos.push("BT", "/F1 8 Tf", "0.39 0.45 0.55 rg", "500 24 Td", "(" + pagina + ") Tj", "ET");
            comandos.push("q", "0.933 0.945 0.961 rg", "0 0 595 842 re f", "Q");
            y = 790;
            pagina += 1;
        }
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
    comandos.push("BT", "/F1 8 Tf", "0.39 0.45 0.55 rg", "500 24 Td", "(" + pagina + ") Tj", "ET");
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
        var corpo = Buffer.isBuffer(objeto) ? objeto : Buffer.from(objeto, "ascii");
        var inicioObjeto = Buffer.from((indice + 1) + " 0 obj\n", "ascii");
        var fimObjeto = Buffer.from("\nendobj\n", "ascii");
        deslocamentos.push(comprimentoAtual);
        partes.push(inicioObjeto, corpo, fimObjeto);
        comprimentoAtual += inicioObjeto.length + corpo.length + fimObjeto.length;
    });
    var xref = comprimentoAtual;
    var tabela = "xref\n0 " + (objetos.length + 1) + "\n0000000000 65535 f \n";
    deslocamentos.slice(1).forEach(function (offset) { tabela += String(offset).padStart(10, "0") + " 00000 n \n"; });
    tabela += "trailer\n<< /Size " + (objetos.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF";
    partes.push(Buffer.from(tabela, "ascii"));
    return Buffer.concat(partes);
}

function slackApi(caminho, token, dados, formulario) {
    return new Promise(function (resolve, reject) {
        var corpo = formulario ? new URLSearchParams(dados).toString() : JSON.stringify(dados);
        var requisicao = https.request({
            hostname: "slack.com", port: 443, path: "/api/" + caminho, method: "POST",
            headers: {
                "Content-Type": formulario ? "application/x-www-form-urlencoded" : "application/json; charset=utf-8",
                "Content-Length": Buffer.byteLength(corpo), "Authorization": "Bearer " + token
            }
        }, function (resposta) {
            var corpoResposta = "";
            resposta.setEncoding("utf8");
            resposta.on("data", function (parte) { corpoResposta += parte; });
            resposta.on("end", function () {
                var resultado;
                try { resultado = JSON.parse(corpoResposta); } catch (erro) { resultado = null; }
                if (resposta.statusCode === 200 && resultado && resultado.ok) return resolve(resultado);
                var codigoErro = resultado && resultado.error ? resultado.error : "HTTP " + resposta.statusCode;
                reject(new Error("Slack " + caminho + ": " + codigoErro));
            });
        });
        requisicao.setTimeout(15000, function () { requisicao.destroy(new Error("Tempo esgotado ao conectar ao Slack.")); });
        requisicao.on("error", function (erro) { reject(erro); });
        requisicao.end(corpo);
    });
}

function enviarPdfSlack(token, canalId, nomeArquivo, pdf, comentario) {
    return slackApi("files.getUploadURLExternal", token, { filename: nomeArquivo, length: String(pdf.length) }, true)
        .then(function (ticket) {
            var destino = new URL(ticket.upload_url);
            if (destino.protocol !== "https:" || destino.hostname !== "files.slack.com") {
                throw new Error("Destino de upload do Slack invalido.");
            }
            return new Promise(function (resolve, reject) {
                var requisicao = https.request({
                    hostname: destino.hostname, port: 443, path: destino.pathname + destino.search,
                    method: "POST", headers: { "Content-Type": "application/pdf", "Content-Length": pdf.length }
                }, function (resposta) {
                    resposta.resume();
                    resposta.on("end", function () {
                        if (resposta.statusCode >= 200 && resposta.statusCode < 300) return resolve();
                        reject(new Error("Upload do PDF recusado pelo Slack (HTTP " + resposta.statusCode + ")."));
                    });
                });
                requisicao.setTimeout(15000, function () { requisicao.destroy(new Error("Tempo esgotado no upload do PDF.")); });
                requisicao.on("error", function (erro) { reject(erro); });
                requisicao.end(pdf);
            }).then(function () {
                return slackApi("files.completeUploadExternal", token, {
                    files: [{ id: ticket.file_id, title: nomeArquivo }], channel_id: canalId,
                    initial_comment: comentario
                }, false);
            });
        });
}

function enviarRelatorioDisco(req, res) {
    var idMaquina = Number(req.params.idMaquina);
    var idEmpresa = Number(req.query.idEmpresa);
    var periodo = PERIODOS_DISCO[req.query.periodo] ? req.query.periodo : "7d";
    var slackToken = process.env.SLACK_BOT_TOKEN;
    var slackCanalId = process.env.SLACK_RELATORIO_CHANNEL_ID;

    if (!Number.isInteger(idMaquina) || idMaquina <= 0 || !Number.isInteger(idEmpresa) || idEmpresa <= 0) {
        return res.status(400).json({ mensagem: "Informe uma máquina e empresa válidas." });
    }
    if (!slackToken || !slackCanalId) {
        return res.status(503).json({ mensagem: "Configure SLACK_BOT_TOKEN e SLACK_RELATORIO_CHANNEL_ID no servidor." });
    }
    if (relatorioEmAndamento) {
        return res.status(429).json({ mensagem: "Já existe um relatório sendo enviado. Aguarde um momento." });
    }
    var tempoRestante = INTERVALO_MINIMO_RELATORIO_MS - (Date.now() - ultimoRelatorioEnviadoEm);
    if (tempoRestante > 0) {
        return res.status(429).json({
            mensagem: "Aguarde " + Math.ceil(tempoRestante / 1000) + " segundos antes de enviar outro relatório."
        });
    }

    relatorioEmAndamento = true;

    dashboardFelipeModel.listarMaquinas(idEmpresa)
        .then(function (maquinas) {
            var maquina = maquinas.find(function (item) { return Number(item.id) === idMaquina; });
            if (!maquina) {
                var erro = new Error("A máquina não está ativa ou não pertence à empresa selecionada.");
                erro.status = 404;
                throw erro;
            }
            var configuracao = PERIODOS_DISCO[periodo];
            return dashboardFelipeModel.buscarResumoDisco(
                idMaquina, idEmpresa, configuracao.horas, configuracao.bucketSegundos
            ).then(function (resumo) {
                var nomeSeguro = String(maquina.nome).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
                    .replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "servidor";
                var nomeArquivo = "relatorio-disco-" + nomeSeguro + "-" + Date.now() + ".pdf";
                var texto = montarTextoRelatorio(maquina, periodo, resumo).replace(/\*/g, "");
                var pdf = gerarPdfRelatorio(texto);
                return enviarPdfSlack(slackToken, slackCanalId, nomeArquivo, pdf,
                    "Relatorio PDF de disco de " + maquina.nome + " (" + periodo + ").");
            });
        })
        .then(function () {
            ultimoRelatorioEnviadoEm = Date.now();
            relatorioEmAndamento = false;
            res.status(200).json({ mensagem: "PDF do relatorio enviado ao Slack." });
        })
        .catch(function (erro) {
            relatorioEmAndamento = false;
            console.error("Erro ao gerar ou enviar relatório de disco:", erro.message || erro);
            res.status(erro.status || 502).json({
                mensagem: erro.status ? erro.message : (erro.message || "Nao foi possivel gerar ou enviar o PDF ao Slack.")
            });
        });
}

function enviarRelatorioRede(req, res) {
    var idMaquina = Number(req.params.idMaquina);
    var idEmpresa = Number(req.query.idEmpresa);
    var periodoHoras = Number(req.query.periodo);
    if (![12, 24, 168, 720].includes(periodoHoras)) periodoHoras = 24;
    var slackToken = process.env.SLACK_BOT_TOKEN;
    var slackCanalId = process.env.SLACK_RELATORIO_CHANNEL_ID;

    if (!Number.isInteger(idMaquina) || idMaquina <= 0 || !Number.isInteger(idEmpresa) || idEmpresa <= 0) {
        return res.status(400).json({ mensagem: "Informe uma máquina e empresa válidas." });
    }
    if (!slackToken || !slackCanalId) {
        return res.status(503).json({ mensagem: "Configure SLACK_BOT_TOKEN e SLACK_RELATORIO_CHANNEL_ID no servidor." });
    }
    if (relatorioRedeEmAndamento) {
        return res.status(429).json({ mensagem: "Já existe um relatório de rede sendo enviado. Aguarde um momento." });
    }
    var tempoRestante = INTERVALO_MINIMO_RELATORIO_MS - (Date.now() - ultimoRelatorioRedeEnviadoEm);
    if (tempoRestante > 0) {
        return res.status(429).json({ mensagem: "Aguarde " + Math.ceil(tempoRestante / 1000) + " segundos antes de enviar outro relatório." });
    }

    relatorioRedeEmAndamento = true;
    dashboardFelipeModel.listarMaquinas(idEmpresa)
        .then(function (maquinas) {
            var maquina = maquinas.find(function (item) { return Number(item.id) === idMaquina; });
            if (!maquina) {
                var erro = new Error("A máquina não está ativa ou não pertence à empresa selecionada.");
                erro.status = 404;
                throw erro;
            }
            return redeModel.buscarCapturasRede(idMaquina, idEmpresa, 10000).then(function (capturas) {
                var limite = Date.now() - periodoHoras * 60 * 60 * 1000;
                capturas = capturas.filter(function (captura) { return new Date(captura.momento).getTime() >= limite; });
                if (!capturas.length) {
                    var semDados = new Error("Não há capturas de rede neste período para gerar o relatório.");
                    semDados.status = 404;
                    throw semDados;
                }
                return { maquina: maquina, capturas: capturas };
            });
        })
        .then(function (dados) {
            var periodosTexto = { 12: "últimas 12 horas", 24: "últimas 24 horas", 168: "últimos 7 dias", 720: "últimos 30 dias" };
            var linhas = [
                "## Identificação", "Máquina: " + dados.maquina.nome,
                "Período: " + periodosTexto[periodoHoras],
                "Capturas incluídas: " + dados.capturas.length,
                "Última captura: " + new Date(dados.capturas[dados.capturas.length - 1].momento).toLocaleString("pt-BR"),
                "## Resumo do tráfego"
            ];
            ["REDE_RECEBIDA", "REDE_ENVIADA"].forEach(function (codigo) {
                var lista = dados.capturas.filter(function (item) { return item.codigo === codigo; });
                var total = lista.reduce(function (soma, item) { return soma + Number(item.valor || 0); }, 0);
                linhas.push((codigo === "REDE_RECEBIDA" ? "Download" : "Upload") + ": " + total.toFixed(2) + " MB em " + lista.length + " capturas");
            });
            linhas.push("## Capturas de rede");
            dados.capturas.forEach(function (item) {
                var momento = new Date(item.momento).toLocaleString("pt-BR");
                linhas.push(momento + " | " + item.codigo + " | " + Number(item.valor).toFixed(2) + " " + (item.unidadeMedida || ""));
            });
            linhas.push("## Geração", "Relatório gerado em: " + new Date().toLocaleString("pt-BR"));
            var texto = linhas.join("\n");
            var pdf = gerarPdfRelatorio(texto, "Monitoramento de rede - relatório de capturas");
            var nomeSeguro = String(dados.maquina.nome).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
                .replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "servidor";
            var nomeArquivo = "relatorio-rede-" + nomeSeguro + "-" + Date.now() + ".pdf";
            return enviarPdfSlack(slackToken, slackCanalId, nomeArquivo, pdf,
                "Relatório PDF das capturas de rede de " + dados.maquina.nome + " (" + periodosTexto[periodoHoras] + ").");
        })
        .then(function () {
            ultimoRelatorioRedeEnviadoEm = Date.now();
            relatorioRedeEmAndamento = false;
            res.status(200).json({ mensagem: "PDF das capturas de rede enviado ao Slack." });
        })
        .catch(function (erro) {
            relatorioRedeEmAndamento = false;
            console.error("Erro ao gerar ou enviar relatório de rede:", erro.message || erro);
            res.status(erro.status || 502).json({ mensagem: erro.message || "Não foi possível enviar o relatório de rede." });
        });
}

module.exports = {
    listarMaquinas,
    buscarDisco,
    enviarRelatorioDisco,
    enviarRelatorioRede
};
