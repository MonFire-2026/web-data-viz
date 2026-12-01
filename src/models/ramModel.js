// src/models/ramModel.js  (ajuste o require abaixo para o mesmo dos seus outros models)
var database = require("../database/config");

// período -> janela em horas e tamanho do balde em minutos (iguais ao PERIODOS do HTML)
var PERIODOS = {
    "6h": { horas: 6, passoMin: 10 },
    "24h": { horas: 24, passoMin: 30 },
    "7d": { horas: 168, passoMin: 120 }
};

// máquina exibida: a primeira ATIVA da empresa
function maquinaAlvo(idEmpresa) {
    return `(SELECT m.id FROM maquina m
             LEFT JOIN configuracao_maquina cm2 ON cm2.fk_maquina = m.id
             LEFT JOIN captura c2 ON c2.fk_configuracao_maquina = cm2.id
             WHERE m.fk_empresa = ${idEmpresa} AND m.situacao = 'ATIVA'
             GROUP BY m.id
             ORDER BY COUNT(c2.id) DESC, m.id DESC
             LIMIT 1)`;
}

// SELECT dos KPIs e da pressão: último valor, média do último minuto e média de ~1h atrás
function buscarResumo(idEmpresa) {
    var instrucao = `
        SELECT tc.codigo,
            (SELECT c.valor FROM captura c
              WHERE c.fk_configuracao_maquina = cm.id
              ORDER BY c.dtHr_captura DESC, c.id DESC LIMIT 1) AS atual,
            (SELECT AVG(c.valor) FROM captura c
              WHERE c.fk_configuracao_maquina = cm.id
                AND c.dtHr_captura >= NOW() - INTERVAL 1 MINUTE) AS media1min,
            (SELECT AVG(c.valor) FROM captura c
              WHERE c.fk_configuracao_maquina = cm.id
                AND c.dtHr_captura BETWEEN NOW() - INTERVAL 65 MINUTE
                                       AND NOW() - INTERVAL 55 MINUTE) AS mediaHa1h
        FROM configuracao_maquina cm
        INNER JOIN componente comp ON comp.id = cm.fk_componente
        INNER JOIN tipo_componente tc ON tc.id = comp.fk_tipo_componente
        WHERE cm.fk_maquina = ${maquinaAlvo(idEmpresa)}
          AND cm.ativa = 1
          AND tc.codigo IN ('RAM_USO', 'RAM_SWAP_ENTRADA', 'RAM_SWAP_SAIDA',
                            'RAM_PSI_SOME', 'RAM_PSI_FULL');
    `;
    return database.executar(instrucao);
}

// SELECT do gráfico: média do uso de RAM por balde de tempo
function buscarEvolucao(idEmpresa, periodo) {
    var cfg = PERIODOS[periodo];
    var passoSeg = cfg.passoMin * 60;

    var instrucao = `
        SELECT FROM_UNIXTIME(FLOOR(UNIX_TIMESTAMP(c.dtHr_captura) / ${passoSeg}) * ${passoSeg}) AS instante,
               ROUND(AVG(c.valor), 1) AS valor
        FROM captura c
        INNER JOIN configuracao_maquina cm ON cm.id = c.fk_configuracao_maquina
        INNER JOIN componente comp ON comp.id = cm.fk_componente
        INNER JOIN tipo_componente tc ON tc.id = comp.fk_tipo_componente
        WHERE cm.fk_maquina = ${maquinaAlvo(idEmpresa)}
          AND tc.codigo = 'RAM_USO'
          AND c.dtHr_captura >= NOW() - INTERVAL ${cfg.horas} HOUR
        GROUP BY instante
        ORDER BY instante;
    `;
    return database.executar(instrucao);
}

module.exports = { PERIODOS, buscarResumo, buscarEvolucao };