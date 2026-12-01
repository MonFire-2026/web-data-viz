var database = require("../database/config");

function buscarCapturas(idMaquina, idEmpresa) {

    var instrucaoSql = `
        SELECT
            c.id AS idCaptura,
            m.id AS idMaquina,
            m.nome AS nomeMaquina,
            c.valor,
            DATE_FORMAT(
                c.dtHr_captura,
                '%Y-%m-%dT%H:%i:%s'
            ) AS momento,

            MAX(
                CASE WHEN na.estado = 'Atenção'
                THEN ma.limite END
            ) AS limiteAtencao,

            MAX(
                CASE WHEN na.estado = 'Crítico'
                THEN ma.limite END
            ) AS limiteCritico

        FROM captura AS c

        INNER JOIN configuracao_maquina AS cm
            ON cm.id = c.fk_configuracao_maquina
            AND cm.ativa = 1

        INNER JOIN maquina AS m
            ON m.id = cm.fk_maquina
            AND m.situacao = 'ATIVA'

        INNER JOIN componente AS comp
            ON comp.id = cm.fk_componente

        INNER JOIN tipo_componente AS tc
            ON tc.id = comp.fk_tipo_componente

        LEFT JOIN metrica_alerta AS ma
            ON ma.fk_configuracao_maquina = cm.id

        LEFT JOIN nivel_alerta AS na
            ON na.id = ma.fk_nivel_alerta

        WHERE m.id = ?
            AND m.fk_empresa = ?
            AND tc.codigo = 'CPU_USO'

        GROUP BY
            c.id,
            m.id,
            m.nome,
            c.valor,
            c.dtHr_captura

        ORDER BY c.dtHr_captura DESC, c.id DESC

        LIMIT 30;
    `;

    return database.executar(
        instrucaoSql,
        [idMaquina, idEmpresa]
    );
}

module.exports = {
    buscarCapturas
};