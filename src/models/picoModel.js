var database = require("../database/config");

var CODIGOS_MONITORADOS = `
    'CPU_USO',
    'RAM_USO',
    'DISCO_USO',
    'REDE_RECEBIDA',
    'REDE_ENVIADA'
`;

function consultaBase(dias) {
    return `
        WITH limites AS (
            SELECT
                ma.fk_configuracao_maquina,
                MAX(CASE WHEN na.estado = 'Atenção' THEN ma.limite END) AS limite_atencao,
                MAX(CASE WHEN na.estado = 'Crítico' THEN ma.limite END) AS limite_critico
            FROM metrica_alerta AS ma
            INNER JOIN nivel_alerta AS na ON na.id = ma.fk_nivel_alerta
            WHERE na.estado IN ('Atenção', 'Crítico')
            GROUP BY ma.fk_configuracao_maquina
        ),
        classificadas AS (
            SELECT
                c.id,
                c.dtHr_captura AS momento,
                m.id AS id_maquina,
                m.nome AS nome_maquina,
                tc.codigo,
                CASE
                    WHEN tc.codigo IN ('REDE_RECEBIDA', 'REDE_ENVIADA')
                        AND c.valor <= LEAST(l.limite_atencao, l.limite_critico)
                        THEN 'CRITICO'
                    WHEN tc.codigo IN ('REDE_RECEBIDA', 'REDE_ENVIADA')
                        AND c.valor <= GREATEST(l.limite_atencao, l.limite_critico)
                        THEN 'ATENCAO'
                    WHEN tc.codigo NOT IN ('REDE_RECEBIDA', 'REDE_ENVIADA')
                        AND c.valor >= l.limite_critico
                        THEN 'CRITICO'
                    WHEN tc.codigo NOT IN ('REDE_RECEBIDA', 'REDE_ENVIADA')
                        AND c.valor >= l.limite_atencao
                        THEN 'ATENCAO'
                    ELSE 'NORMAL'
                END AS nivel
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
            INNER JOIN limites AS l
                ON l.fk_configuracao_maquina = cm.id
            WHERE m.fk_empresa = ?
                AND (? = 0 OR m.id = ?)
                AND c.dtHr_captura >= DATE_SUB(CURRENT_TIMESTAMP, INTERVAL ${dias} DAY)
                AND tc.codigo IN (${CODIGOS_MONITORADOS})
                AND (? = '' OR tc.codigo = ?)
        )
    `;
}

function buscarAgregados(idEmpresa, dias, codigo, idMaquina) {
    var sql = consultaBase(dias) + `
        SELECT
            DATE_FORMAT(momento, '%Y-%m-%d') AS data,
            WEEKDAY(momento) AS diaSemana,
            HOUR(momento) AS hora,
            id_maquina AS idMaquina,
            nome_maquina AS nomeMaquina,
            codigo,
            nivel,
            COUNT(*) AS quantidade,
            DATE_FORMAT(MAX(momento), '%Y-%m-%dT%H:%i:%s') AS ultimaOcorrencia
        FROM classificadas
        WHERE nivel <> 'NORMAL'
        GROUP BY
            DATE_FORMAT(momento, '%Y-%m-%d'), WEEKDAY(momento), HOUR(momento),
            id_maquina, nome_maquina, codigo, nivel
        ORDER BY data, hora, id_maquina, codigo, nivel;
    `;

    return database.executar(sql, [idEmpresa, idMaquina, idMaquina, codigo, codigo]);
}

module.exports = {
    buscarAgregados
};
