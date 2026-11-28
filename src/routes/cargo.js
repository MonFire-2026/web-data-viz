var express = require("express");
var router = express.Router();
var cargoController = require("../controllers/cargoController");

router.get("/listar", function (req, res) {
    cargoController.listar(req, res);
});

router.post("/cadastrar", function (req, res) {
    cargoController.cadastrar(req, res);
});

router.put("/editar/:id", function (req, res) {
    cargoController.editar(req, res);
});

router.delete("/excluir/:id", function (req, res) {
    cargoController.excluir(req, res);
});

module.exports = router;