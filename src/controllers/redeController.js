
var redeModel = require("../models/redeModel");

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

module.exports = {
    buscarCapturas
};
