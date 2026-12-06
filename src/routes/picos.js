var express = require("express");
var router = express.Router();
var picoController = require("../controllers/picoController");

router.get("/resumo/:idEmpresa", function (req, res) {
    picoController.buscarResumo(req, res);
});

module.exports = router;
