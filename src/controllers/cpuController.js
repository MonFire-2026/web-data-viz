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

module.exports = {
    buscarCapturas
};