// src/routes/ram.js
var express = require("express");
var router = express.Router();
var ramController = require("../controllers/ramController");

router.get("/resumo/:idEmpresa/:idMaquina", ramController.resumo);
router.get("/evolucao/:idEmpresa/:idMaquina/:periodo", ramController.evolucao);
router.post("/relatorio/:idEmpresa/:idMaquina/:periodo", ramController.enviarRelatorioSlack);

module.exports = router;