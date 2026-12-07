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

            TIMESTAMPDIFF(
                SECOND,
                c.dtHr_captura,
                NOW()
            ) AS segundosDesdeCaptura,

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

function buscarResumoPeriodo(idMaquina, idEmpresa, segundos) {

    const sql = `
        SELECT
            COUNT(*) AS quantidadeCapturas,
            ROUND(AVG(c.valor), 2) AS media,
            ROUND(MAX(c.valor), 2) AS pico
        FROM captura AS c
        INNER JOIN configuracao_maquina AS cm
            ON cm.id = c.fk_configuracao_maquina
            AND cm.ativa = 1
        INNER JOIN maquina AS m
            ON m.id = cm.fk_maquina
            AND m.situacao = 'ATIVA'
        INNER JOIN componente AS comp
            ON comp.id = cm.fk_componente
            AND comp.status_atividade = 1
        INNER JOIN tipo_componente AS tc
            ON tc.id = comp.fk_tipo_componente
        WHERE m.id = ?
            AND m.fk_empresa = ?
            AND tc.codigo = 'CPU_USO'
            AND c.dtHr_captura >=
                DATE_SUB(NOW(), INTERVAL ? SECOND);
    `;

    return database.executar(
        sql,
        [idMaquina, idEmpresa, segundos]
    );
}


function buscarHistoricoPeriodo(
    idMaquina,
    idEmpresa,
    segundos,
    intervaloAgrupamento
) {

    const sql = `
        SELECT
            DATE_FORMAT(
                MAX(c.dtHr_captura),
                '%Y-%m-%dT%H:%i:%s'
            ) AS momento,

            ROUND(AVG(c.valor), 2) AS valor,
            ROUND(MAX(c.valor), 2) AS pico,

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
            AND comp.status_atividade = 1

        INNER JOIN tipo_componente AS tc
            ON tc.id = comp.fk_tipo_componente

        LEFT JOIN metrica_alerta AS ma
            ON ma.fk_configuracao_maquina = cm.id

        LEFT JOIN nivel_alerta AS na
            ON na.id = ma.fk_nivel_alerta

        WHERE m.id = ?
            AND m.fk_empresa = ?
            AND tc.codigo = 'CPU_USO'
            AND c.dtHr_captura >=
                DATE_SUB(NOW(), INTERVAL ? SECOND)

        GROUP BY FLOOR(
            UNIX_TIMESTAMP(c.dtHr_captura) / ?
        )

        ORDER BY MAX(c.dtHr_captura) ASC;
    `;

    return database.executar(sql, [
        idMaquina,
        idEmpresa,
        segundos,
        intervaloAgrupamento
    ]);
}


function buscarTempoEstados(idMaquina, idEmpresa, segundos) {

    const sql = `
        SELECT
            COALESCE(SUM(
                CASE WHEN valor >= limiteCritico
                    THEN duracao ELSE 0 END
            ), 0) AS segundosCriticos,

            COALESCE(SUM(
                CASE WHEN valor < limiteCritico
                    AND valor >= limiteAtencao
                    THEN duracao ELSE 0 END
            ), 0) AS segundosAtencao,

            COALESCE(SUM(
                CASE WHEN valor < limiteAtencao
                    THEN duracao ELSE 0 END
            ), 0) AS segundosNormais

        FROM (
            SELECT
                valor,
                limiteAtencao,
                limiteCritico,

                LEAST(
                    GREATEST(
                        TIMESTAMPDIFF(
                            SECOND,
                            momento,
                            COALESCE(proximaCaptura, NOW())
                        ),
                        0
                    ),
                    4
                ) AS duracao

            FROM (
                SELECT
                    c.valor,
                    c.dtHr_captura AS momento,

                    MAX(
                        CASE WHEN na.estado = 'Atenção'
                        THEN ma.limite END
                    ) AS limiteAtencao,

                    MAX(
                        CASE WHEN na.estado = 'Crítico'
                        THEN ma.limite END
                    ) AS limiteCritico,

                    LEAD(c.dtHr_captura) OVER (
                        ORDER BY c.dtHr_captura, c.id
                    ) AS proximaCaptura

                FROM captura AS c

                INNER JOIN configuracao_maquina AS cm
                    ON cm.id = c.fk_configuracao_maquina
                    AND cm.ativa = 1

                INNER JOIN maquina AS m
                    ON m.id = cm.fk_maquina
                    AND m.situacao = 'ATIVA'

                INNER JOIN componente AS comp
                    ON comp.id = cm.fk_componente
                    AND comp.status_atividade = 1

                INNER JOIN tipo_componente AS tc
                    ON tc.id = comp.fk_tipo_componente

                LEFT JOIN metrica_alerta AS ma
                    ON ma.fk_configuracao_maquina = cm.id

                LEFT JOIN nivel_alerta AS na
                    ON na.id = ma.fk_nivel_alerta

                WHERE m.id = ?
                    AND m.fk_empresa = ?
                    AND tc.codigo = 'CPU_USO'
                    AND c.dtHr_captura >=
                        DATE_SUB(NOW(), INTERVAL ? SECOND)
                    AND c.dtHr_captura <= NOW()

                GROUP BY
                    c.id,
                    c.valor,
                    c.dtHr_captura

            ) AS capturas

        ) AS intervalos;
    `;

    return database.executar(sql, [
        idMaquina,
        idEmpresa,
        segundos
    ]);
}

module.exports = {
    buscarCapturas,
    buscarResumoPeriodo,
    buscarHistoricoPeriodo,
    buscarTempoEstados
};