var database = require("../database/config");

var CODIGOS_MONITORADOS = `
    'CPU_USO',
    'RAM_USO',
    'DISCO_USO',
    'REDE_RECEBIDA',
    'REDE_ENVIADA'
`;

function filtroMaquinas(idMaquinas) {
    if (!idMaquinas || idMaquinas.length === 0) {
        return { sql: "", valores: [] };
    }

    return {
        sql: ` AND m.id IN (${idMaquinas.map(function () { return "?"; }).join(",")})`,
        valores: idMaquinas
    };
}

function consultaBase(dias, idMaquinas) {
    var filtro = filtroMaquinas(idMaquinas);
    return {
        filtro: filtro,
        sql: `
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
                    ON cm.id = c.fk_configuracao_maquina AND cm.ativa = 1
                INNER JOIN maquina AS m
                    ON m.id = cm.fk_maquina AND m.situacao = 'ATIVA'
                INNER JOIN componente AS comp
                    ON comp.id = cm.fk_componente AND comp.status_atividade = 1
                INNER JOIN tipo_componente AS tc ON tc.id = comp.fk_tipo_componente
                INNER JOIN limites AS l ON l.fk_configuracao_maquina = cm.id
                WHERE m.fk_empresa = ?
                    ${filtro.sql}
                    AND c.dtHr_captura >= DATE_SUB(CURRENT_TIMESTAMP, INTERVAL ${dias} DAY)
                    AND tc.codigo IN (${CODIGOS_MONITORADOS})
                    AND tc.codigo = ?
            )
        `
    };
}

function buscarAgregados(idEmpresa, dias, codigo, idMaquinas) {
    var base = consultaBase(dias, idMaquinas);
    var sql = base.sql + `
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
        GROUP BY DATE_FORMAT(momento, '%Y-%m-%d'), WEEKDAY(momento), HOUR(momento),
            id_maquina, nome_maquina, codigo, nivel
        ORDER BY data, hora, id_maquina, codigo, nivel;
    `;

    return database.executar(sql, [idEmpresa].concat(base.filtro.valores, [codigo]));
}

function buscarBoxplot(idEmpresa, dias, codigo, idMaquinas) {
    var base = consultaBase(dias, idMaquinas);
    var sql = `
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
        amostras AS (
            SELECT
                m.id AS id_maquina,
                m.nome AS nome_maquina,
                tc.codigo,
                mc.unidade_medida AS unidade,
                c.valor,
                l.limite_atencao,
                l.limite_critico
            FROM captura AS c
            INNER JOIN configuracao_maquina AS cm ON cm.id = c.fk_configuracao_maquina AND cm.ativa = 1
            INNER JOIN maquina AS m ON m.id = cm.fk_maquina AND m.situacao = 'ATIVA'
            INNER JOIN componente AS comp ON comp.id = cm.fk_componente AND comp.status_atividade = 1
            INNER JOIN tipo_componente AS tc ON tc.id = comp.fk_tipo_componente
            INNER JOIN metrica_componente AS mc ON mc.id = tc.fk_metrica_componente
            LEFT JOIN limites AS l ON l.fk_configuracao_maquina = cm.id
            WHERE m.fk_empresa = ?
                ${base.filtro.sql}
                AND c.dtHr_captura >= DATE_SUB(CURRENT_TIMESTAMP, INTERVAL ${dias} DAY)
                AND tc.codigo = ?
        ),
        ordenadas AS (
            SELECT *, ROW_NUMBER() OVER (PARTITION BY id_maquina ORDER BY valor) AS posicao,
                COUNT(*) OVER (PARTITION BY id_maquina) AS quantidade
            FROM amostras
        ),
        quartis AS (
            SELECT
                id_maquina, MAX(nome_maquina) AS nome_maquina, MAX(codigo) AS codigo,
                MAX(unidade) AS unidade, MAX(limite_atencao) AS limite_atencao,
                MAX(limite_critico) AS limite_critico, MAX(quantidade) AS quantidade,
                AVG(CASE WHEN posicao IN (FLOOR((FLOOR(quantidade / 2) + 1) / 2),
                    CEIL((FLOOR(quantidade / 2) + 1) / 2)) THEN valor END) AS q1,
                AVG(CASE WHEN posicao IN (FLOOR((quantidade + 1) / 2),
                    CEIL((quantidade + 1) / 2)) THEN valor END) AS mediana,
                AVG(CASE WHEN posicao IN (FLOOR(quantidade / 2) + MOD(quantidade, 2) +
                    FLOOR((FLOOR(quantidade / 2) + 1) / 2),
                    FLOOR(quantidade / 2) + MOD(quantidade, 2) +
                    CEIL((FLOOR(quantidade / 2) + 1) / 2)) THEN valor END) AS q3
            FROM ordenadas
            GROUP BY id_maquina
        ),
        cercas AS (
            SELECT *, q3 - q1 AS iqr,
                q1 - 1.5 * (q3 - q1) AS cerca_inferior,
                q3 + 1.5 * (q3 - q1) AS cerca_superior
            FROM quartis
        ),
        resumos AS (
            SELECT c.*, MIN(CASE WHEN o.valor >= c.cerca_inferior AND o.valor <= c.cerca_superior
                THEN o.valor END) AS bigode_inferior,
                MAX(CASE WHEN o.valor >= c.cerca_inferior AND o.valor <= c.cerca_superior
                THEN o.valor END) AS bigode_superior
            FROM cercas AS c
            INNER JOIN ordenadas AS o ON o.id_maquina = c.id_maquina
            GROUP BY c.id_maquina, c.nome_maquina, c.codigo, c.unidade,
                c.limite_atencao, c.limite_critico, c.quantidade, c.q1, c.mediana,
                c.q3, c.iqr, c.cerca_inferior, c.cerca_superior
        )
        SELECT r.id_maquina AS idMaquina, r.nome_maquina AS nome, r.codigo,
            r.unidade AS unidadeMedida, r.quantidade, r.q1, r.mediana, r.q3,
            r.bigode_inferior AS bigodeInferior, r.bigode_superior AS bigodeSuperior,
            r.limite_atencao AS limiteAtencao, r.limite_critico AS limiteCritico,
            o.valor AS valorAtipico
        FROM resumos AS r
        LEFT JOIN ordenadas AS o ON o.id_maquina = r.id_maquina
            AND (o.valor < r.cerca_inferior OR o.valor > r.cerca_superior)
        ORDER BY r.nome_maquina, o.valor;
    `;

    return database.executar(sql, [idEmpresa].concat(base.filtro.valores, [codigo]));
}

function validarMaquinas(idEmpresa, idMaquinas) {
    if (!idMaquinas || idMaquinas.length === 0) return Promise.resolve(true);
    var marcadores = idMaquinas.map(function () { return "?"; }).join(",");
    var sql = `SELECT COUNT(DISTINCT id) AS quantidade FROM maquina
        WHERE fk_empresa = ? AND situacao = 'ATIVA' AND id IN (${marcadores})`;
    return database.executar(sql, [idEmpresa].concat(idMaquinas)).then(function (linhas) {
        return Number(linhas[0].quantidade) === idMaquinas.length;
    });
}

function validarEmpresa(idEmpresa) {
    return database.executar("SELECT id FROM empresa WHERE id = ? LIMIT 1", [idEmpresa])
        .then(function (linhas) { return linhas.length === 1; });
}

module.exports = { buscarAgregados, buscarBoxplot, validarMaquinas, validarEmpresa };
