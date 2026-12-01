var express = require("express");
var router = express.Router();

var cpuController = require("../controllers/cpuController");

router.get("/capturas/:idMaquina", function (req, res) {

    cpuController.buscarCapturas(req, res);

});
module.exports = router;