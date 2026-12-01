// src/controllers/ramController.js
var ramModel = require("../models/ramModel");

function lerIdEmpresa(req, res) {
    var id = Number(req.params.idEmpresa);
    if (!Number.isInteger(id) || id <= 0) {
        res.status(400).send("idEmpresa inválido.");
        return null;
    }
    return id;
}

function arredondar(valor) {
    return valor === null || valor === undefined ? 0 : Number(Number(valor).toFixed(2));
}

// GET /ram/resumo/:idEmpresa  -> mesmo objeto que o dashboardRam.html esperava
async function resumo(req, res) {
    var idEmpresa = lerIdEmpresa(req, res);
    if (idEmpresa === null) return;

    try {
        var linhas = await ramModel.buscarResumo(idEmpresa);
        var porCodigo = {};
        linhas.forEach(function (l) { porCodigo[l.codigo] = l; });

        var ram = porCodigo.RAM_USO;
        if (!ram || ram.atual === null) {
            return res.status(404).send("Ainda não há capturas de memória RAM para esta empresa.");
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

// GET /ram/evolucao/:idEmpresa/:periodo   (6h | 24h | 7d)
async function evolucao(req, res) {
    var idEmpresa = lerIdEmpresa(req, res);
    if (idEmpresa === null) return;

    if (!ramModel.PERIODOS[req.params.periodo]) {
        return res.status(400).send("Período inválido. Use 6h, 24h ou 7d.");
    }

    try {
        var linhas = await ramModel.buscarEvolucao(idEmpresa, req.params.periodo);
        res.json(linhas.map(function (l) {
            return { instante: l.instante, valor: Number(l.valor) };
        }));
    } catch (erro) {
        console.error("Erro ao buscar evolução da RAM:", erro.sqlMessage || erro);
        res.status(500).send("Erro ao buscar a evolução do consumo.");
    }
}

module.exports = { resumo, evolucao };