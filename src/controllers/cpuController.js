var cpuModel = require("../models/cpuModel");

async function buscarCapturas(req, res) {

    var idMaquina = Number(req.params.idMaquina);
    var idEmpresa = Number(req.query.idEmpresa);

    if (
        !Number.isInteger(idMaquina)
        || idMaquina <= 0
        || !Number.isInteger(idEmpresa)
        || idEmpresa <= 0
    ) {

        return res.status(400).send(
            "Informe uma máquina e uma empresa válidas."
        );
    }

    try {

        var capturas = await cpuModel.buscarCapturas(
            idMaquina,
            idEmpresa
        );

        return res.status(200).json(capturas);

    } catch (erro) {

        console.error(
            "Erro ao buscar capturas de CPU:",
            erro.message
        );

        return res.status(500).send(
            "Não foi possível consultar as capturas de CPU."
        );
    }
}


const PERIODOS_CPU = {
    "30min": {
        segundos: 1800,
        agrupamento: 30
    },
    "1h": {
        segundos: 3600,
        agrupamento: 60
    },
    "24h": {
        segundos: 86400,
        agrupamento: 600
    },
    "7d": {
        segundos: 604800,
        agrupamento: 3600
    }
};

async function buscarAnalise(req, res) {

    const idMaquina = Number(req.params.idMaquina);
    const idEmpresa = Number(req.query.idEmpresa);
    const periodo = req.query.periodo || "30min";

    if (
        !Number.isSafeInteger(idMaquina) ||
        idMaquina <= 0 ||
        !Number.isSafeInteger(idEmpresa) ||
        idEmpresa <= 0
    ) {
        return res.status(400).json({
            erro: "Máquina ou empresa inválida."
        });
    }

    const configuracao = PERIODOS_CPU[periodo];

    if (!configuracao) {
        return res.status(400).json({
            erro: "Período inválido."
        });
    }

    try {


        const [resumo, historico, estados] = await Promise.all([

            cpuModel.buscarResumoPeriodo(
                idMaquina,
                idEmpresa,
                configuracao.segundos
            ),

            cpuModel.buscarHistoricoPeriodo(
                idMaquina,
                idEmpresa,
                configuracao.segundos,
                configuracao.agrupamento
            ),

            cpuModel.buscarTempoEstados(
                idMaquina,
                idEmpresa,
                configuracao.segundos
            )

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

        console.error(
            "Erro ao consultar análise de CPU:",
            erro.message
        );

        return res.status(500).json({
            erro: "Erro ao consultar análise de CPU."
        });
    }
}


module.exports = {
    buscarCapturas,
    buscarAnalise
};