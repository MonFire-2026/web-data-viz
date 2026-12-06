
var redeModel = require("../models/redeModel");
var dashboardFelipeModel = require("../models/dashboardFelipeModel");
var https = require("https");
var URL = require("url").URL;

function inteiroPositivo(valor) {
    var numero = Number(valor);

    return Number.isInteger(numero) && numero > 0
        ? numero
        : null;
}

// Download e Upload: cada captura já representa o tráfego do intervalo.
function calcularTrafego(capturas) {
    var historico = [];
    var total = 0;
    var ultimaVelocidade = 0;

    for (var i = 0; i < capturas.length; i++) {
        var atual = capturas[i];
        var valor = Number(atual.valor);

        if (!Number.isFinite(valor) || valor < 0) {
            continue;
        }

        total += valor;

        // A primeira captura não possui intervalo anterior para comparação.
        if (i === 0) {
            continue;
        }

        var anterior = capturas[i - 1];

        var tempoAnterior = new Date(anterior.momento).getTime();
        var tempoAtual = new Date(atual.momento).getTime();

        var intervaloSegundos = (tempoAtual - tempoAnterior) / 1000;

        if (intervaloSegundos <= 0 || !Number.isFinite(intervaloSegundos)) {
            continue;
        }

        // MB transferidos por segundo.
        var velocidade = valor / intervaloSegundos;

        ultimaVelocidade = velocidade;

        historico.push({
            momento: atual.momento,
            variacao: Number(valor.toFixed(4)),
            porSegundo: Number(velocidade.toFixed(4))
        });
    }

    return {
        total: Number(total.toFixed(4)),
        ultimaVelocidade: Number(ultimaVelocidade.toFixed(4)),
        historico: historico
    };
}

// Pacotes, erros, descartes e colisões: são contadores acumulados.
function calcularContadores(capturas) {
    var historico = [];
    var total = 0;
    var ultimaVelocidade = 0;

    for (var i = 1; i < capturas.length; i++) {
        var anterior = capturas[i - 1];
        var atual = capturas[i];

        var diferenca = Number(atual.valor) - Number(anterior.valor);

        var tempoAnterior = new Date(anterior.momento).getTime();
        var tempoAtual = new Date(atual.momento).getTime();

        var intervaloSegundos = (tempoAtual - tempoAnterior) / 1000;

        if (
            diferenca < 0 ||
            intervaloSegundos <= 0 ||
            !Number.isFinite(diferenca) ||
            !Number.isFinite(intervaloSegundos)
        ) {
            continue;
        }

        var porSegundo = diferenca / intervaloSegundos;

        total += diferenca;
        ultimaVelocidade = porSegundo;

        historico.push({
            momento: atual.momento,
            variacao: Number(diferenca.toFixed(4)),
            porSegundo: Number(porSegundo.toFixed(4))
        });
    }

    return {
        total: Number(total.toFixed(4)),
        ultimaVelocidade: Number(ultimaVelocidade.toFixed(4)),
        historico: historico
    };
}

async function buscarCapturas(req, res) {
    var idMaquina = inteiroPositivo(req.params.idMaquina);
    var idEmpresa = inteiroPositivo(req.params.idEmpresa);

    var limite = req.query.limite
        ? inteiroPositivo(req.query.limite)
        : 2000;

    if (!idMaquina || !idEmpresa || !limite) {
        return res.status(400).send("Parâmetros inválidos.");
    }

    if (limite > 10000) {
        return res.status(400).send("O limite máximo é 10000.");
    }

    try {
        var capturas = await redeModel.buscarCapturasRede(
            idMaquina,
            idEmpresa,
            limite
        );

        if (capturas.length === 0) {
            return res.status(200).json({
                mensagem: "Nenhuma captura de rede encontrada.",
                resumo: {},
                historico: {}
            });
        }

        // Separa as capturas de acordo com o código da métrica.
        var metricas = {};

        capturas.forEach(function (captura) {
            if (!metricas[captura.codigo]) {
                metricas[captura.codigo] = [];
            }

            metricas[captura.codigo].push(captura);
        });

        // Download e Upload já são valores por intervalo.
        var recebida = calcularTrafego(
            metricas.REDE_RECEBIDA || []
        );

        var enviada = calcularTrafego(
            metricas.REDE_ENVIADA || []
        );

        // As demais métricas são contadores acumulados.
        var pacotesRecebidos = calcularContadores(
            metricas.REDE_PACOTES_RECEBIDOS || []
        );

        var pacotesEnviados = calcularContadores(
            metricas.REDE_PACOTES_ENVIADOS || []
        );

        var errosRecebidos = calcularContadores(
            metricas.REDE_ERROS_RECEBIDOS || []
        );

        var errosEnviados = calcularContadores(
            metricas.REDE_ERROS_ENVIADOS || []
        );

        var descartesRecebidos = calcularContadores(
            metricas.REDE_DESCARTES_RECEBIDOS || []
        );

        var colisoes = calcularContadores(
            metricas.REDE_COLISOES || []
        );

        // Monta os dados para o dashboard.
        var resultado = {
            maquina: {
                id: idMaquina,
                nome: capturas[0].nomeMaquina
            },

            resumo: {
                totalRecebidoMB: recebida.total,
                totalEnviadoMB: enviada.total,

                velocidadeRecebimentoMBs: recebida.ultimaVelocidade,
                velocidadeEnvioMBs: enviada.ultimaVelocidade,

                pacotesRecebidos: pacotesRecebidos.total,
                pacotesEnviados: pacotesEnviados.total,

                errosRecebidos: errosRecebidos.total,
                errosEnviados: errosEnviados.total,

                descartesRecebidos: descartesRecebidos.total,
                colisoes: colisoes.total
            },

            historico: {
                recebimento: recebida.historico,
                envio: enviada.historico,

                pacotesRecebidos: pacotesRecebidos.historico,
                pacotesEnviados: pacotesEnviados.historico,

                errosRecebidos: errosRecebidos.historico,
                errosEnviados: errosEnviados.historico,

                descartesRecebidos: descartesRecebidos.historico,
                colisoes: colisoes.historico
            }
        };

        return res.status(200).json(resultado);

    } catch (erro) {
        console.error("Erro ao buscar capturas de rede:", erro);

        return res.status(500).send(
            "Não foi possível consultar as capturas de rede."
        );
    }
}

var ultimoRelatorioEnviadoEm = 0;
var relatorioEmAndamento = false;
var intervaloMinimoRelatorioMs = 60 * 1000;
var periodos = {
    "12": { horas: 12, texto: "últimas 12 horas" },
    "24": { horas: 24, texto: "últimas 24 horas" },
    "7": { horas: 168, texto: "últimos 7 dias" },
    "30": { horas: 720, texto: "últimos 30 dias" }
};

function formatarDataHora(data) {
    return new Intl.DateTimeFormat("pt-BR", {
        timeZone: "America/Sao_Paulo",
        dateStyle: "short",
        timeStyle: "medium"
    }).format(data);
}

function resumirTrafego(capturas) {
    var totalMb = 0;
    var velocidades = [];
    for (var i = 0; i < capturas.length; i++) {
        var valor = Number(capturas[i].valor);
        if (!Number.isFinite(valor) || valor < 0) continue;
        totalMb += valor;
        if (i === 0) continue;
        var segundos = (new Date(capturas[i].momento).getTime() - new Date(capturas[i - 1].momento).getTime()) / 1000;
        if (segundos > 0 && Number.isFinite(segundos)) velocidades.push(valor / segundos);
    }
    var media = velocidades.length ? velocidades.reduce(function (soma, valor) { return soma + valor; }, 0) / velocidades.length : 0;
    var pico = velocidades.length ? Math.max.apply(null, velocidades) : 0;
    return { totalMb: totalMb, mediaMbps: media * 8, picoMbps: pico * 8 };
}

function totalContador(capturas) {
    var total = 0;
    for (var i = 1; i < capturas.length; i++) {
        var diferenca = Number(capturas[i].valor) - Number(capturas[i - 1].valor);
        if (Number.isFinite(diferenca) && diferenca >= 0) total += diferenca;
    }
    return total;
}

function numero(valor, casas) {
    return Number(valor || 0).toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
}

function montarTextoRelatorio(maquina, periodo, capturas) {
    var porCodigo = {};
    capturas.forEach(function (captura) {
        if (!porCodigo[captura.codigo]) porCodigo[captura.codigo] = [];
        porCodigo[captura.codigo].push(captura);
    });
    var download = resumirTrafego(porCodigo.REDE_RECEBIDA || []);
    var upload = resumirTrafego(porCodigo.REDE_ENVIADA || []);
    var erros = totalContador(porCodigo.REDE_ERROS_RECEBIDOS || []) + totalContador(porCodigo.REDE_ERROS_ENVIADOS || []);
    var ultimaCaptura = capturas.length ? formatarDataHora(new Date(capturas[capturas.length - 1].momento)) : "Sem captura";

    return [
        "## Identificacao",
        "Maquina: " + maquina.nome,
        "Periodo analisado: " + periodo.texto,
        "Capturas consideradas: " + capturas.length,
        "Ultima captura: " + ultimaCaptura,
        "## Trafego de rede",
        "Download acumulado: " + numero(download.totalMb, 2) + " MB",
        "Velocidade media de download: " + numero(download.mediaMbps, 2) + " Mbps",
        "Pico de download: " + numero(download.picoMbps, 2) + " Mbps",
        "Upload acumulado: " + numero(upload.totalMb, 2) + " MB",
        "Velocidade media de upload: " + numero(upload.mediaMbps, 2) + " Mbps",
        "Pico de upload: " + numero(upload.picoMbps, 2) + " Mbps",
        "## Indicadores de rede",
        "Pacotes recebidos: " + numero(totalContador(porCodigo.REDE_PACOTES_RECEBIDOS || []), 0),
        "Pacotes enviados: " + numero(totalContador(porCodigo.REDE_PACOTES_ENVIADOS || []), 0),
        "Erros de rede: " + numero(erros, 0),
        "Pacotes descartados: " + numero(totalContador(porCodigo.REDE_DESCARTES_RECEBIDOS || []), 0),
        "Colisoes: " + numero(totalContador(porCodigo.REDE_COLISOES || []), 0),
        "## Geracao",
        "Relatorio gerado em: " + formatarDataHora(new Date())
    ].join("\n");
}

function gerarPdfRelatorioRede(texto) {
    function limpar(linha) {
        return String(linha).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
            .replace(/[^\x20-\x7E]/g, "?").replace(/([\\()])/g, "\\$1");
    }
    var linhas = texto.split("\n");
    var comandos = [
        "q", "0.933 0.945 0.961 rg", "0 0 595 842 re f",
        "0.863 0.149 0.149 rg", "0 778 595 64 re f", "Q",
        "BT", "/F2 20 Tf", "1 1 1 rg", "42 813 Td", "(MonFire) Tj",
        "/F1 9 Tf", "0 -19 Td", "(Monitoramento preditivo de servidores - relatorio de rede) Tj", "ET"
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
        if (valor) comandos.push("BT", "/F2 10 Tf", "0.09 0.125 0.2 rg", "1 0 0 1 385 " + (y + 2) + " Tm", "(" + limpar(valor) + ") Tj", "ET");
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
            var retorno = "";
            resposta.setEncoding("utf8");
            resposta.on("data", function (parte) { retorno += parte; });
            resposta.on("end", function () {
                var resultado;
                try { resultado = JSON.parse(retorno); } catch (erro) { resultado = null; }
                if (resposta.statusCode === 200 && resultado && resultado.ok) return resolve(resultado);
                reject(new Error("Slack recusou o envio do PDF (" + (resultado && resultado.error || "HTTP " + resposta.statusCode) + ")."));
            });
        });
        requisicao.setTimeout(15000, function () { requisicao.destroy(new Error("Tempo esgotado ao conectar ao Slack.")); });
        requisicao.on("error", reject);
        requisicao.end(corpo);
    });
}

function enviarPdfSlack(token, canalId, nomeArquivo, pdf, comentario) {
    return slackApi("files.getUploadURLExternal", token, { filename: nomeArquivo, length: String(pdf.length) }, true)
        .then(function (ticket) {
            var destino = new URL(ticket.upload_url);
            if (destino.protocol !== "https:" || destino.hostname !== "files.slack.com") throw new Error("Destino de upload do Slack inválido.");
            return new Promise(function (resolve, reject) {
                var requisicao = https.request({
                    hostname: destino.hostname, port: 443, path: destino.pathname + destino.search,
                    method: "POST", headers: { "Content-Type": "application/pdf", "Content-Length": pdf.length }
                }, function (resposta) {
                    resposta.resume();
                    resposta.on("end", function () {
                        if (resposta.statusCode >= 200 && resposta.statusCode < 300) return resolve();
                        reject(new Error("O Slack recusou o PDF (HTTP " + resposta.statusCode + ")."));
                    });
                });
                requisicao.setTimeout(15000, function () { requisicao.destroy(new Error("Tempo esgotado ao enviar o PDF.")); });
                requisicao.on("error", reject);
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

function enviarRelatorio(req, res) {
    var idMaquina = Number(req.params.idMaquina);
    var idEmpresa = Number(req.query.idEmpresa);
    var periodo = periodos[String(req.query.periodo)];
    var slackToken = process.env.SLACK_BOT_TOKEN;
    var slackCanalId = process.env.SLACK_RELATORIO_CHANNEL_ID;

    if (!Number.isInteger(idMaquina) || idMaquina <= 0 || !Number.isInteger(idEmpresa) || idEmpresa <= 0) {
        return res.status(400).json({ mensagem: "Informe uma máquina e empresa válidas." });
    }
    if (!periodo) return res.status(400).json({ mensagem: "Selecione um período válido para o relatório." });
    if (!slackToken || !slackCanalId) {
        return res.status(503).json({ mensagem: "Configure SLACK_BOT_TOKEN e SLACK_RELATORIO_CHANNEL_ID no servidor." });
    }
    if (relatorioEmAndamento) return res.status(429).json({ mensagem: "Já existe um relatório de rede sendo enviado. Aguarde um momento." });
    var tempoRestante = intervaloMinimoRelatorioMs - (Date.now() - ultimoRelatorioEnviadoEm);
    if (tempoRestante > 0) return res.status(429).json({ mensagem: "Aguarde " + Math.ceil(tempoRestante / 1000) + " segundos antes de enviar outro relatório." });

    relatorioEmAndamento = true;
    dashboardFelipeModel.listarMaquinas(idEmpresa)
        .then(function (maquinas) {
            var maquina = maquinas.find(function (item) { return Number(item.id) === idMaquina; });
            if (!maquina) {
                var erro = new Error("A máquina selecionada não está ativa ou não pertence à empresa.");
                erro.status = 404;
                throw erro;
            }
            return redeModel.buscarCapturasRede(idMaquina, idEmpresa, 10000).then(function (capturas) {
                var limite = Date.now() - periodo.horas * 60 * 60 * 1000;
                capturas = capturas.filter(function (captura) { return new Date(captura.momento).getTime() >= limite; });
                if (!capturas.length) {
                    var semDados = new Error("Não há capturas de rede nesse período para gerar o relatório.");
                    semDados.status = 404;
                    throw semDados;
                }
                return { maquina: maquina, capturas: capturas };
            });
        })
        .then(function (dados) {
            var nomeSeguro = String(dados.maquina.nome).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
                .replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "maquina";
            var nomeArquivo = "relatorio-rede-" + nomeSeguro + "-" + Date.now() + ".pdf";
            var texto = montarTextoRelatorio(dados.maquina, periodo, dados.capturas);
            var pdf = gerarPdfRelatorioRede(texto);
            return enviarPdfSlack(slackToken, slackCanalId, nomeArquivo, pdf,
                "Relatório PDF de rede de " + dados.maquina.nome + " (" + periodo.texto + ").");
        })
        .then(function () {
            ultimoRelatorioEnviadoEm = Date.now();
            relatorioEmAndamento = false;
            res.status(200).json({ mensagem: "Relatório PDF de rede enviado ao Slack." });
        })
        .catch(function (erro) {
            relatorioEmAndamento = false;
            console.error("Erro ao gerar ou enviar relatório de rede:", erro.message || erro);
            res.status(erro.status || 502).json({ mensagem: erro.message || "Não foi possível enviar o relatório de rede." });
        });
}


module.exports = {
    buscarCapturas,
    enviarRelatorioRede: enviarRelatorio
};
