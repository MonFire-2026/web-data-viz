
var express = require("express");
var router = express.Router();

var redeController = require("../controllers/redeController");
console.log("ROTA DE REDE CARREGADA!");

router.get("/capturas/:idMaquina/:idEmpresa", function (req, res) {
    redeController.buscarCapturas(req, res);
});

router.post("/relatorios/:idMaquina", function (req, res) {
    redeController.enviarRelatorioRede(req, res);
});

module.exports = router;
