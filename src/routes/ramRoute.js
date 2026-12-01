// src/routes/ram.js
var express = require("express");
var router = express.Router();
var ramController = require("../controllers/ramController");

router.get("/resumo/:idEmpresa", ramController.resumo);
router.get("/evolucao/:idEmpresa/:periodo", ramController.evolucao);

module.exports = router;