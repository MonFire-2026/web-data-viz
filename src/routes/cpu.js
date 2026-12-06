var express = require("express");
var router = express.Router();

var cpuController = require("../controllers/cpuController");

router.get("/capturas/:idMaquina", function (req, res) {

    cpuController.buscarCapturas(req, res);

});

router.get("/analise/:idMaquina", function (req, res) {
    cpuController.buscarAnalise(req, res);
});

router.post("/relatorio/:idMaquina", function (req, res) {
    cpuController.enviarRelatorioCpu(req, res);
});

module.exports = router;