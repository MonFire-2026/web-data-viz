var database = require("../database/config");

var CODIGOS_DISCO_AUTOMATICOS = [
    "DISCO_USO", "DISCO_TOTAL", "DISCO_DISPONIVEL", "DISCO_EM_USO",
    "DISCO_LEITURA", "DISCO_ESCRITA", "DISCO_LATENCIA"
];

async function ativarMetricasDiscoAutomaticas(transacao, idMaquina) {
    var codigos = CODIGOS_DISCO_AUTOMATICOS.map(function () { return "?"; }).join(", ");

    await transacao.executar(`
        INSERT INTO configuracao_maquina (fk_maquina, fk_componente, ativa)
        SELECT ?, comp.id, 1
        FROM componente AS comp
        INNER JOIN tipo_componente AS tc ON tc.id = comp.fk_tipo_componente
        WHERE comp.status_atividade = 1
            AND tc.codigo IN (${codigos})
        ON DUPLICATE KEY UPDATE ativa = 1;
    `, [idMaquina].concat(CODIGOS_DISCO_AUTOMATICOS));

    // Limites padrão do uso do disco; limites definidos pelo formulário são preservados.
    await transacao.executar(`
        INSERT INTO metrica_alerta (fk_configuracao_maquina, fk_nivel_alerta, limite)
        SELECT cm.id, na.id,
            CASE na.estado
                WHEN 'Atenção' THEN 75
                WHEN 'Crítico' THEN 90
            END
        FROM configuracao_maquina AS cm
        INNER JOIN componente AS comp ON comp.id = cm.fk_componente
        INNER JOIN tipo_componente AS tc ON tc.id = comp.fk_tipo_componente
        CROSS JOIN nivel_alerta AS na
        WHERE cm.fk_maquina = ?
            AND cm.ativa = 1
            AND tc.codigo = 'DISCO_USO'
            AND na.estado IN ('Atenção', 'Crítico')
            AND NOT EXISTS (
                SELECT 1
                FROM metrica_alerta AS existente
                WHERE existente.fk_configuracao_maquina = cm.id
                    AND existente.fk_nivel_alerta = na.id
            );
    `, [idMaquina]);
}

function listarPorEmpresa(idEmpresa) {
    var instrucaoSql = `
        SELECT
            m.id,
            m.nome,
            m.hostname,
            m.mac,
            m.ip,
            m.sistema_operacional AS sistemaOperacional,
            m.situacao,
            CASE WHEN m.ativo = 1 THEN 'Ativo' ELSE 'Inativo' END AS statusAtivo,
            DATE_FORMAT(m.dtHr_ativacao, '%Y-%m-%dT%H:%i:%s') AS dataCadastro,
            DATE_FORMAT(m.dtHr_ativacao, '%Y-%m-%dT%H:%i:%s') AS dataAtivacao,
            DATE_FORMAT(ca.dtHr_inativacao, '%Y-%m-%dT%H:%i:%s') AS codigoExpiraEm,
            DATE_FORMAT(ultima_captura.dtHr_captura, '%Y-%m-%dT%H:%i:%s') AS ultimaCaptura,
            CASE
                WHEN m.situacao = 'ATIVA'
                    AND (
                        ultima_captura.dtHr_captura IS NULL
                        OR ultima_captura.dtHr_captura < DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 5 MINUTE)
                    )
                THEN 1
                ELSE 0
            END AS semCapturaRecente,
            COUNT(CASE WHEN cm.ativa = 1 THEN 1 END) AS quantidadeMetricas
        FROM maquina AS m
        LEFT JOIN codigo_ativacao AS ca ON ca.fk_maquina = m.id
        LEFT JOIN configuracao_maquina AS cm ON cm.fk_maquina = m.id
        LEFT JOIN (
            SELECT
                configuracao.fk_maquina,
                MAX(captura.dtHr_captura) AS dtHr_captura
            FROM captura
            INNER JOIN configuracao_maquina AS configuracao
                ON configuracao.id = captura.fk_configuracao_maquina
                AND configuracao.ativa = 1
            GROUP BY configuracao.fk_maquina
        ) AS ultima_captura ON ultima_captura.fk_maquina = m.id
        WHERE m.fk_empresa = ?
        GROUP BY
            m.id, m.nome, m.hostname, m.mac, m.ip, m.sistema_operacional,
            m.situacao, m.dtHr_ativacao, m.dtHr_ativacao, ca.dtHr_inativacao,
            ultima_captura.dtHr_captura, m.ativo
        ORDER BY m.nome;
    `;

    return database.executar(instrucaoSql, [idEmpresa]);
}

function listarMetricasAtivas() {
    var instrucaoSql = `
        SELECT
            comp.id,
            tc.codigo,
            CONCAT(tc.nome, ' - ', mc.nome) AS nome,
            mc.unidade_medida AS unidadeMedida,
            mc.especificacao AS descricao
        FROM componente AS comp
        INNER JOIN tipo_componente AS tc ON tc.id = comp.fk_tipo_componente
        INNER JOIN metrica_componente AS mc ON mc.id = tc.fk_metrica_componente
        WHERE comp.status_atividade = 1
        ORDER BY tc.nome, mc.nome;
    `;

    return database.executar(instrucaoSql);
}

function buscarMetricasAtivasPorIds(idsMetricas) {
    var marcadores = idsMetricas.map(function () { return "?"; }).join(", ");
    var instrucaoSql = `
        SELECT
            comp.id,
            tc.codigo,
            CONCAT(tc.nome, ' - ', mc.nome) AS nome,
            mc.unidade_medida AS unidadeMedida
        FROM componente AS comp
        INNER JOIN tipo_componente AS tc ON tc.id = comp.fk_tipo_componente
        INNER JOIN metrica_componente AS mc ON mc.id = tc.fk_metrica_componente
        WHERE comp.status_atividade = 1
            AND comp.id IN (${marcadores})
        ORDER BY comp.id;
    `;

    return database.executar(instrucaoSql, idsMetricas);
}

function buscarPermissaoCadastro(idSolicitante, idEmpresa) {
    var instrucaoSql = `
        SELECT c.funcao AS cargo
        FROM usuario AS u
        INNER JOIN usuario_cargo AS uc
            ON uc.fk_usuario = u.id
            AND uc.dtHr_inativacao IS NULL
        INNER JOIN cargo AS c ON c.id = uc.fk_cargo
        WHERE u.id = ?
            AND u.fk_empresa = ?
            AND u.ativo = 1
        ORDER BY FIELD(c.funcao, 'Administrador', 'Gerente', 'Técnico', 'Comum')
        LIMIT 1;
    `;

    return database.executar(instrucaoSql, [idSolicitante, idEmpresa]);
}

function cadastrarPendente(nome, idEmpresa, codigoHash, codigoExpiraEm, metricas) {
    return database.executarTransacao(async function (transacao) {
        var resultadoMaquina = await transacao.executar(`
            INSERT INTO maquina (nome, situacao, fk_empresa)
            VALUES (?, 'PENDENTE', ?);
        `, [nome, idEmpresa]);

        await transacao.executar(`
            INSERT INTO codigo_ativacao (
                codigo_hash, dtHr_inativacao, usado, fk_maquina
            ) VALUES (?, ?, 0, ?);
        `, [codigoHash, codigoExpiraEm, resultadoMaquina.insertId]);

        for (var metrica of metricas) {
            var resultadoConfiguracao = await transacao.executar(`
                INSERT INTO configuracao_maquina (fk_maquina, fk_componente)
                VALUES (?, ?);
            `, [
                resultadoMaquina.insertId,
                metrica.idMetrica
            ]);

            await transacao.executar(`
                INSERT INTO metrica_alerta (
                    fk_configuracao_maquina, fk_nivel_alerta, limite
                )
                SELECT
                    ?,
                    id,
                    CASE estado
                        WHEN 'Atenção' THEN ?
                        WHEN 'Crítico' THEN ?
                    END
                FROM nivel_alerta
                WHERE estado IN ('Atenção', 'Crítico');
            `, [
                resultadoConfiguracao.insertId,
                metrica.limiteAtencao,
                metrica.limiteCritico
            ]);
        }

        // O coletor Java grava oito métricas de rede. A tela de cadastro
        // configura apenas recebimento e envio; vincule também os seis
        // contadores para toda máquina nova.
        await transacao.executar(`
            INSERT INTO configuracao_maquina (fk_maquina, fk_componente)
            SELECT ?, comp.id
            FROM componente AS comp
            INNER JOIN tipo_componente AS tc
                ON tc.id = comp.fk_tipo_componente
            WHERE comp.status_atividade = 1
                AND tc.codigo IN (
                    'REDE_RECEBIDA',
                    'REDE_ENVIADA',
                    'REDE_PACOTES_RECEBIDOS',
                    'REDE_PACOTES_ENVIADOS',
                    'REDE_ERROS_RECEBIDOS',
                    'REDE_ERROS_ENVIADOS',
                    'REDE_DESCARTES_RECEBIDOS',
                    'REDE_COLISOES'
                )
                AND NOT EXISTS (
                    SELECT 1
                    FROM configuracao_maquina AS existente
                    WHERE existente.fk_maquina = ?
                        AND existente.fk_componente = comp.id
                );
        `, [resultadoMaquina.insertId, resultadoMaquina.insertId]);

        await ativarMetricasDiscoAutomaticas(transacao, resultadoMaquina.insertId);

        return resultadoMaquina;
    });
}

function buscarMaquinaPorEmpresa(idMaquina, idEmpresa) {
    var instrucaoSql = `
        SELECT
            m.id, m.nome, m.hostname, m.mac, m.ip,
            m.sistema_operacional AS sistemaOperacional,
            m.situacao,
            DATE_FORMAT(m.dtHr_ativacao, '%Y-%m-%dT%H:%i:%s') AS dataCadastro,
            DATE_FORMAT(m.dtHr_ativacao, '%Y-%m-%dT%H:%i:%s') AS dataAtivacao,
            DATE_FORMAT(ca.dtHr_inativacao, '%Y-%m-%dT%H:%i:%s') AS codigoExpiraEm
        FROM maquina AS m
        LEFT JOIN codigo_ativacao AS ca ON ca.fk_maquina = m.id
        WHERE m.id = ?
            AND m.fk_empresa = ?
        LIMIT 1;
    `;

    return database.executar(instrucaoSql, [idMaquina, idEmpresa]);
}

function listarConfiguracao(idMaquina) {
    var instrucaoSql = `
        SELECT
            comp.id,
            tc.codigo,
            CONCAT(tc.nome, ' - ', mc.nome) AS nome,
            mc.unidade_medida AS unidadeMedida,
            mc.especificacao AS descricao,
            MAX(CASE WHEN na.estado = 'Atenção' THEN ma.limite END) AS limiteAtencao,
            MAX(CASE WHEN na.estado = 'Crítico' THEN ma.limite END) AS limiteCritico
        FROM configuracao_maquina AS cm
        INNER JOIN componente AS comp ON comp.id = cm.fk_componente
        INNER JOIN tipo_componente AS tc ON tc.id = comp.fk_tipo_componente
        INNER JOIN metrica_componente AS mc ON mc.id = tc.fk_metrica_componente
        LEFT JOIN metrica_alerta AS ma ON ma.fk_configuracao_maquina = cm.id
        LEFT JOIN nivel_alerta AS na ON na.id = ma.fk_nivel_alerta
        WHERE cm.fk_maquina = ?
            AND cm.ativa = 1
            AND comp.status_atividade = 1
        GROUP BY comp.id, tc.codigo, tc.nome, mc.nome, mc.unidade_medida, mc.especificacao
        ORDER BY tc.nome, mc.nome;
    `;

    return database.executar(instrucaoSql, [idMaquina]);
}

function atualizarConfiguracao(idMaquina, metricas) {
    return database.executarTransacao(async function (transacao) {
        await transacao.executar(`
            UPDATE configuracao_maquina
            SET ativa = 0
            WHERE fk_maquina = ?;
        `, [idMaquina]);

        for (var metrica of metricas) {
            var resultadoConfiguracao = await transacao.executar(`
                INSERT INTO configuracao_maquina (fk_maquina, fk_componente, ativa)
                VALUES (?, ?, 1)
                ON DUPLICATE KEY UPDATE
                    id = LAST_INSERT_ID(id),
                    ativa = 1;
            `, [
                idMaquina,
                metrica.idMetrica
            ]);

            await transacao.executar(`
                INSERT INTO metrica_alerta (
                    fk_configuracao_maquina, fk_nivel_alerta, limite
                )
                SELECT
                    ?,
                    id,
                    CASE estado
                        WHEN 'Atenção' THEN ?
                        WHEN 'Crítico' THEN ?
                    END
                FROM nivel_alerta
                WHERE estado IN ('Atenção', 'Crítico')
                ON DUPLICATE KEY UPDATE limite = VALUES(limite);
            `, [
                resultadoConfiguracao.insertId,
                metrica.limiteAtencao,
                metrica.limiteCritico
            ]);
        }

        await ativarMetricasDiscoAutomaticas(transacao, idMaquina);
    });
}

function regenerarCodigo(idMaquina, idEmpresa, codigoHash, codigoExpiraEm) {
    var instrucaoSql = `
        UPDATE codigo_ativacao AS ca
        INNER JOIN maquina AS m ON m.id = ca.fk_maquina
        SET ca.codigo_hash = ?,
            ca.dtHr_ativacao = CURRENT_TIMESTAMP,
            ca.dtHr_atualizacao = CURRENT_TIMESTAMP,
            ca.dtHr_inativacao = ?,
            ca.usado = 0
        WHERE ca.fk_maquina = ?
            AND m.fk_empresa = ?
            AND m.situacao = 'PENDENTE';
    `;

    return database.executar(instrucaoSql, [codigoHash, codigoExpiraEm, idMaquina, idEmpresa]);
}

function buscarDadosParaDesativacao(idMaquina, idEmpresa, idSolicitante) {
    return database.executar(`
        SELECT m.id
        FROM maquina AS m
        INNER JOIN usuario AS u ON u.id = ?
            AND u.fk_empresa = m.fk_empresa
            AND u.ativo = 1
        INNER JOIN usuario_cargo AS uc ON uc.fk_usuario = u.id
            AND uc.dtHr_inativacao IS NULL
        INNER JOIN cargo AS c ON c.id = uc.fk_cargo
            AND c.funcao IN ('Administrador', 'Gerente')
        WHERE m.id = ?
            AND m.fk_empresa = ?
            AND m.ativo = 1
            AND m.situacao IN ('PENDENTE', 'ATIVA')
        LIMIT 1;
    `, [idSolicitante, idMaquina, idEmpresa]);
}

function desativar(idMaquina, idEmpresa) {
    return database.executarTransacao(async function (transacao) {
        var resultado = await transacao.executar(`
            UPDATE maquina
            SET ativo = 0,
                situacao = 'INATIVA',
                dtHr_inativacao = CURRENT_TIMESTAMP,
                dtHr_atualizacao = CURRENT_TIMESTAMP
            WHERE id = ?
                AND fk_empresa = ?
                AND ativo = 1
                AND situacao IN ('PENDENTE', 'ATIVA');
        `, [idMaquina, idEmpresa]);
        if (resultado.affectedRows == 1) {
            await transacao.executar(`
                UPDATE codigo_ativacao
                SET usado = 1, dtHr_atualizacao = CURRENT_TIMESTAMP
                WHERE fk_maquina = ? AND usado = 0;
            `, [idMaquina]);
        }
        return resultado;
    });
}

module.exports = {
    listarPorEmpresa,
    listarMetricasAtivas,
    buscarMetricasAtivasPorIds,
    buscarPermissaoCadastro,
    cadastrarPendente,
    buscarMaquinaPorEmpresa,
    listarConfiguracao,
    atualizarConfiguracao,
    regenerarCodigo,
    buscarDadosParaDesativacao,
    desativar
};
