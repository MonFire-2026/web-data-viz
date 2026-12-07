const express = require('express');
const router = express.Router();
const relatorioDashboardController = require('../controllers/relatorioDashboardController');

router.post('/dashboard/:tipo/:idEmpresa', relatorioDashboardController.enviar);

module.exports = router;
