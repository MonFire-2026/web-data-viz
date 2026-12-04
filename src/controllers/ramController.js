// src/controllers/ramController.js
var ramModel = require("../models/ramModel");
var https = require("https");
var relatorioRamEmAndamento = false;
var ultimoRelatorioRamEnviadoEm = 0;
var INTERVALO_MINIMO_RELATORIO_RAM_MS = 60 * 1000;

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

<<<<<<< Updated upstream
// GET /ram/resumo/:idEmpresa/:idMaquina
=======
function lerIdMaquina(req, res) {
    if (!req.query.idMaquina) return null;
    var id = Number(req.query.idMaquina);
    if (!Number.isInteger(id) || id <= 0) {
        res.status(400).send("idMaquina inválido.");
        return undefined;
    }
    return id;
}

// GET /ram/resumo/:idEmpresa  -> mesmo objeto que o dashboardRam.html esperava
>>>>>>> Stashed changes
async function resumo(req, res) {
    var idEmpresa = lerIdEmpresa(req, res);
    if (idEmpresa === null) return;
    var idMaquina = lerIdMaquina(req, res);
<<<<<<< Updated upstream
    if (idMaquina === null) return;
=======
    if (idMaquina === undefined) return;
>>>>>>> Stashed changes

    try {
        var linhas = await ramModel.buscarResumo(idEmpresa, idMaquina);
        var porCodigo = {};
        linhas.forEach(function (l) { porCodigo[l.codigo] = l; });

        var ram = porCodigo.RAM_USO;
        if (!ram || ram.atual === null) {
            return res.status(404).send("Ainda não há capturas de memória RAM para esta máquina.");
        }

        function campo(codigo, nome) {
            return porCodigo[codigo] ? porCodigo[codigo][nome] : null;
        }

        res.json({
            usoAtual: arredondar(ram.atual),
            variacaoUltimaHora: ram.mediaHa1h === null ? 0 : arredondar(ram.atual - ram.mediaHa1h),
            swapEntrada: arredondar(campo("RAM_SWAP_ENTRADA", "media1min")),
            swapSaida: arredondar(campo("RAM_SWAP_SAIDA", "media1min")),
            psiSome: arredondar(campo("RAM_PSI_SOME", "atual")),
            psiFull: arredondar(campo("RAM_PSI_FULL", "atual"))
        });
    } catch (erro) {
        console.error("Erro ao buscar resumo da RAM:", erro.sqlMessage || erro);
        res.status(500).send("Erro ao buscar os dados de memória RAM.");
    }
}

<<<<<<< Updated upstream
// GET /ram/evolucao/:idEmpresa/:idMaquina/:periodo   (6h | 24h | 7d)
=======
// GET /ram/evolucao/:idEmpresa/:periodo   (24h | 7d | 30d)
>>>>>>> Stashed changes
async function evolucao(req, res) {
    var idEmpresa = lerIdEmpresa(req, res);
    if (idEmpresa === null) return;
    var idMaquina = lerIdMaquina(req, res);
<<<<<<< Updated upstream
    if (idMaquina === null) return;
=======
    if (idMaquina === undefined) return;
>>>>>>> Stashed changes

    if (!ramModel.PERIODOS[req.params.periodo]) {
        return res.status(400).send("Período inválido. Use 24h, 7d ou 30d.");
    }

    try {
<<<<<<< Updated upstream
        var linhas = await ramModel.buscarEvolucao(idEmpresa, idMaquina, req.params.periodo);
=======
        var linhas = await ramModel.buscarEvolucao(idEmpresa, req.params.periodo, idMaquina);
>>>>>>> Stashed changes
        res.json(linhas.map(function (l) {
            return { instante: l.instante, valor: Number(l.valor) };
        }));
    } catch (erro) {
        console.error("Erro ao buscar evolução da RAM:", erro.sqlMessage || erro);
        res.status(500).send("Erro ao buscar a evolução do consumo.");
    }
}

<<<<<<< Updated upstream
function enviarMensagemSlack(token, canalId, texto) {
    return new Promise(function (resolve, reject) {
        var corpo = JSON.stringify({ channel: canalId, text: texto });
        var requisicao = https.request({
            hostname: "slack.com",
            port: 443,
            path: "/api/chat.postMessage",
            method: "POST",
            headers: {
                "Content-Type": "application/json; charset=utf-8",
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
                if (resposta.statusCode === 200 && resultado && resultado.ok) return resolve();
                reject(new Error("Slack chat.postMessage: "
                    + (resultado && resultado.error ? resultado.error : "HTTP " + resposta.statusCode)));
            });
        });
        requisicao.setTimeout(15000, function () {
            requisicao.destroy(new Error("Tempo esgotado ao enviar o relatório ao Slack."));
        });
        requisicao.on("error", function (erro) { reject(erro); });
        requisicao.end(corpo);
    });
}

function formatarRelatorioRam(nomeMaquina, periodo, resumo, evolucaoRam) {
    var linhas = [
        "*Relatório de memória RAM — " + nomeMaquina + " — " + periodo + "*",
        "Uso atual: " + resumo.usoAtual + "%",
        "Variação na última hora: " + resumo.variacaoUltimaHora + "%",
        "Swap entrada: " + resumo.swapEntrada + " MB/s",
        "Swap saída: " + resumo.swapSaida + " MB/s",
        "PSI some: " + resumo.psiSome + "%",
        "PSI full: " + resumo.psiFull + "%",
        "",
        "*Evolução do uso da RAM:*"
    ];

    evolucaoRam.forEach(function (ponto) {
        linhas.push(new Date(ponto.instante).toLocaleString("pt-BR") + ": "
            + Number(ponto.valor).toFixed(1) + "%");
    });
    return linhas.join("\n");
}

async function enviarRelatorioSlack(req, res) {
    var idEmpresa = lerIdEmpresa(req, res);
    if (idEmpresa === null) return;
    var idMaquina = lerIdMaquina(req, res);
    if (idMaquina === null) return;

    var periodo = req.params.periodo;
    if (!ramModel.PERIODOS[periodo]) {
        return res.status(400).json({ mensagem: "Período inválido. Use 6h, 24h ou 7d." });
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
        var linhas = resultados[0];
        var porCodigo = {};
        linhas.forEach(function (linha) { porCodigo[linha.codigo] = linha; });
        var ram = porCodigo.RAM_USO;
        if (!ram || ram.atual === null) {
            return res.status(404).json({
                mensagem: "Ainda não há capturas de memória RAM para esta máquina."
            });
        }

        function campo(codigo, nome) {
            return porCodigo[codigo] ? porCodigo[codigo][nome] : null;
        }
        var dadosResumo = {
            usoAtual: arredondar(ram.atual),
            variacaoUltimaHora: ram.mediaHa1h === null ? 0 : arredondar(ram.atual - ram.mediaHa1h),
            swapEntrada: arredondar(campo("RAM_SWAP_ENTRADA", "media1min")),
            swapSaida: arredondar(campo("RAM_SWAP_SAIDA", "media1min")),
            psiSome: arredondar(campo("RAM_PSI_SOME", "atual")),
            psiFull: arredondar(campo("RAM_PSI_FULL", "atual"))
        };
        var dadosEvolucao = resultados[1].map(function (ponto) {
            return { instante: ponto.instante, valor: Number(ponto.valor) };
        });

        await enviarMensagemSlack(
            slackToken,
            slackCanalId,
            formatarRelatorioRam(ram.nomeMaquina, periodo, dadosResumo, dadosEvolucao)
        );
        ultimoRelatorioRamEnviadoEm = Date.now();
        return res.status(200).json({ mensagem: "Relatório de RAM enviado ao Slack." });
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
=======
module.exports = { resumo, evolucao };
>>>>>>> Stashed changes
