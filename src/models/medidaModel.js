var database = require("../database/config");

function consultaCapturas(limite) {
    return `
        SELECT
            DATE_FORMAT(MAX(c.dtHr_captura), '%H:%i:%s') AS momento_grafico,
            MAX(CASE WHEN tc.codigo = 'CPU_USO' THEN c.valor END) AS cpu,
            MAX(CASE WHEN tc.codigo = 'RAM_USO' THEN c.valor END) AS ram,
            MAX(CASE WHEN tc.codigo = 'DISCO_USO' THEN c.valor END) AS disco
        FROM captura AS c
        INNER JOIN configuracao_maquina AS cm
            ON cm.id = c.fk_configuracao_maquina
            AND cm.ativa = 1
        INNER JOIN maquina AS m ON m.id = cm.fk_maquina
        INNER JOIN componente AS comp ON comp.id = cm.fk_componente
        INNER JOIN tipo_componente AS tc ON tc.id = comp.fk_tipo_componente
        WHERE cm.fk_maquina = ?
            AND m.fk_empresa = ?
            AND tc.codigo IN ('CPU_USO', 'RAM_USO', 'DISCO_USO')
        GROUP BY DATE_FORMAT(c.dtHr_captura, '%Y-%m-%d %H:%i:%s')
        ORDER BY MAX(c.dtHr_captura) DESC
        LIMIT ${limite};
    `;
}

function buscarUltimasMedidas(idMaquina, idEmpresa, limiteLinhas) {
    return database.executar(consultaCapturas(limiteLinhas), [idMaquina, idEmpresa]);
}

function buscarMedidasEmTempoReal(idMaquina, idEmpresa) {
    return database.executar(consultaCapturas(1), [idMaquina, idEmpresa]);
}

function buscarCapturasPorComponente(idEmpresa, codigoComponente, limiteLinhas) {
    var instrucaoSql = `
        SELECT
            c.id AS idCaptura,
            m.id AS idMaquina,
            m.nome AS nomeMaquina,
            tc.codigo,
            mc.unidade_medida AS unidadeMedida,
            c.valor,
            DATE_FORMAT(c.dtHr_captura, '%Y-%m-%dT%H:%i:%s') AS momento,
            MAX(CASE WHEN na.estado = 'Atenção' THEN ma.limite END) AS limiteAtencao,
            MAX(CASE WHEN na.estado = 'Crítico' THEN ma.limite END) AS limiteCritico
        FROM captura AS c
        INNER JOIN configuracao_maquina AS cm
            ON cm.id = c.fk_configuracao_maquina
            AND cm.ativa = 1
        INNER JOIN maquina AS m
            ON m.id = cm.fk_maquina
            AND m.situacao = 'ATIVA'
        INNER JOIN componente AS comp ON comp.id = cm.fk_componente
        INNER JOIN tipo_componente AS tc ON tc.id = comp.fk_tipo_componente
        INNER JOIN metrica_componente AS mc ON mc.id = tc.fk_metrica_componente
        INNER JOIN metrica_alerta AS ma ON ma.fk_configuracao_maquina = cm.id
        INNER JOIN nivel_alerta AS na
            ON na.id = ma.fk_nivel_alerta
            AND na.estado IN ('Atenção', 'Crítico')
        WHERE m.fk_empresa = ?
            AND tc.codigo = ?
        GROUP BY
            c.id, m.id, m.nome, tc.codigo, mc.unidade_medida,
            c.valor, c.dtHr_captura
        ORDER BY c.dtHr_captura DESC
        LIMIT ${limiteLinhas};
    `;

    return database.executar(instrucaoSql, [idEmpresa, codigoComponente]);
}

function buscarCapturasParaResumo(idEmpresa, dias, limiteLinhas, idMaquina, codigo) {
    var filtros = [];
    var parametros = [idEmpresa];
    if (idMaquina !== null && idMaquina !== undefined) {
        filtros.push("AND m.id = ?");
        parametros.push(idMaquina);
    }
    if (codigo && codigo !== "TODOS") {
        filtros.push("AND tc.codigo = ?");
        parametros.push(codigo);
    }
    var instrucaoSql = `
        SELECT
            c.id AS idCaptura,
            m.id AS idMaquina,
            m.nome AS nomeMaquina,
            tc.codigo,
            c.valor,
            DATE_FORMAT(c.dtHr_captura, '%Y-%m-%dT%H:%i:%s') AS momento,
            MAX(CASE WHEN na.estado = 'Atenção' THEN ma.limite END) AS limiteAtencao,
            MAX(CASE WHEN na.estado = 'Crítico' THEN ma.limite END) AS limiteCritico
        FROM captura AS c
        INNER JOIN configuracao_maquina AS cm ON cm.id = c.fk_configuracao_maquina
        INNER JOIN maquina AS m ON m.id = cm.fk_maquina
        INNER JOIN componente AS comp ON comp.id = cm.fk_componente
        INNER JOIN tipo_componente AS tc ON tc.id = comp.fk_tipo_componente
        INNER JOIN metrica_alerta AS ma ON ma.fk_configuracao_maquina = cm.id
        INNER JOIN nivel_alerta AS na
            ON na.id = ma.fk_nivel_alerta
            AND na.estado IN ('Atenção', 'Crítico')
        WHERE m.fk_empresa = ?
            AND c.dtHr_captura >= DATE_SUB(CURRENT_TIMESTAMP, INTERVAL ${dias} DAY)
            AND tc.codigo IN (
                'CPU_USO', 'RAM_USO', 'DISCO_USO',
                'REDE_RECEBIDA', 'REDE_ENVIADA'
            )
            ${filtros.join("\n            ")}
        GROUP BY
            c.id, m.id, m.nome, tc.codigo, c.valor, c.dtHr_captura
        ORDER BY c.dtHr_captura DESC
        LIMIT ${limiteLinhas};
    `;

    return database.executar(instrucaoSql, parametros);
}

function buscarCorrelacaoProcessos(idMaquina, limite = 10, dias = 30) {
    var instrucaoSql = `
        SELECT
            c.id AS idCaptura,
            DATE_FORMAT(c.dtHr_captura, '%H:%i:%s') AS horario,
            c.valor AS usoRamPct,
            COALESCE(SUM(ca.qtd_instancias), 0) AS totalProcessos,
            COUNT(ca.id) AS totalAplicativos
        FROM captura AS c
        INNER JOIN configuracao_maquina AS cm ON cm.id = c.fk_configuracao_maquina
        INNER JOIN componente AS comp ON comp.id = cm.fk_componente
        INNER JOIN tipo_componente AS tc ON tc.id = comp.fk_tipo_componente
        INNER JOIN captura_aplicativo AS ca ON ca.fk_captura = c.id
        WHERE cm.fk_maquina = ${idMaquina}
        AND tc.codigo = 'RAM_USO'
        AND c.dtHr_captura >= DATE_SUB(CURRENT_TIMESTAMP, INTERVAL ${dias} DAY)
        GROUP BY c.id, c.dtHr_captura, c.valor
        ORDER BY c.dtHr_captura DESC, c.id DESC
        LIMIT ${limite};
    `;

    return database.executar(instrucaoSql);
}

function buscarAplicativosAtuais(idMaquina) {
    var instrucaoSql = `
        SELECT
            c.id AS idCaptura,
            DATE_FORMAT(c.dtHr_captura, '%d/%m/%Y %H:%i:%s') AS dataHora,
            c.valor AS usoRamPct,
            MAX(CASE WHEN na.estado = 'Atenção' THEN ma.limite END) AS limiteAtencao,
            MAX(CASE WHEN na.estado = 'Crítico' THEN ma.limite END) AS limiteCritico,
            ca.nome,
            ca.qtd_instancias AS qtdInstancias,
            ca.status,
            ca.uso_cpu AS usoCpu,
            ca.memoria_mb AS memoriaMb,
            ca.disco_mb_s AS discoMbS,
            ca.rede_mbps AS redeMbps
        FROM captura_aplicativo AS ca
        INNER JOIN captura AS c ON c.id = ca.fk_captura
        INNER JOIN configuracao_maquina AS cm ON cm.id = c.fk_configuracao_maquina
        LEFT JOIN metrica_alerta AS ma ON ma.fk_configuracao_maquina = cm.id
        LEFT JOIN nivel_alerta AS na
            ON na.id = ma.fk_nivel_alerta
            AND na.estado IN ('Atenção', 'Crítico')
        WHERE ca.fk_captura = (
            SELECT c2.id
            FROM captura AS c2
            INNER JOIN configuracao_maquina AS cm2 ON cm2.id = c2.fk_configuracao_maquina
            INNER JOIN componente AS comp2 ON comp2.id = cm2.fk_componente
            INNER JOIN tipo_componente AS tc2 ON tc2.id = comp2.fk_tipo_componente
            INNER JOIN captura_aplicativo AS ca2 ON ca2.fk_captura = c2.id
            WHERE cm2.fk_maquina = ${idMaquina}
              AND tc2.codigo = 'RAM_USO'
            ORDER BY c2.dtHr_captura DESC, c2.id DESC
            LIMIT 1
        )
        GROUP BY
            c.id,
            c.dtHr_captura,
            c.valor,
            ca.id,
            ca.nome,
            ca.qtd_instancias,
            ca.status,
            ca.uso_cpu,
            ca.memoria_mb,
            ca.disco_mb_s,
            ca.rede_mbps
        ORDER BY ca.memoria_mb DESC;
    `;

    return database.executar(instrucaoSql);
}

function buscarContextoRelatorioProcessos(idMaquina, idEmpresa) {
    var filtroEmpresa = idEmpresa ? "AND m.fk_empresa = ?" : "";
    var parametros = idEmpresa ? [idMaquina, idEmpresa] : [idMaquina];

    var instrucaoSql = `
        SELECT
            m.id AS idMaquina,
            m.nome AS nomeMaquina,
            m.hostname,
            m.ip,
            COALESCE(e.razao_social, 'MonFire') AS nomeEmpresa
        FROM maquina AS m
        LEFT JOIN empresa AS e ON e.id = m.fk_empresa
        WHERE m.id = ?
            ${filtroEmpresa}
        LIMIT 1;
    `;

    return database.executar(instrucaoSql, parametros);
}

module.exports = {
    buscarUltimasMedidas,
    buscarMedidasEmTempoReal,
    buscarCapturasPorComponente,
    buscarCapturasParaResumo,
    buscarCorrelacaoProcessos,
    buscarAplicativosAtuais,
    buscarContextoRelatorioProcessos
};