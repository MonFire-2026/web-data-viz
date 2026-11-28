
var database = require("../database/config");

function listar() {
    var instrucaoSql = `
        SELECT
            c.id,
            c.funcao,
            COUNT(DISTINCT CASE
                WHEN uc.dtHr_inativacao IS NULL THEN uc.fk_usuario
            END) AS usuariosAtivos,
            COUNT(DISTINCT uc.fk_usuario) AS usuariosHistorico
        FROM cargo AS c
        LEFT JOIN usuario_cargo AS uc
            ON uc.fk_cargo = c.id
        GROUP BY c.id, c.funcao
        ORDER BY c.funcao;
    `;

    return database.executar(instrucaoSql);
}

function buscarPorId(idCargo) {
    var instrucaoSql = `
        SELECT id, funcao
        FROM cargo
        WHERE id = ?
        LIMIT 1;
    `;

    return database.executar(instrucaoSql, [idCargo]);
}

function buscarPorNome(funcao) {
    var instrucaoSql = `
        SELECT id, funcao
        FROM cargo
        WHERE funcao = ?
        LIMIT 1;
    `;

    return database.executar(instrucaoSql, [funcao]);
}

function buscarPorNomeDiferenteId(funcao, idCargo) {
    var instrucaoSql = `
        SELECT id, funcao
        FROM cargo
        WHERE funcao = ?
            AND id <> ?
        LIMIT 1;
    `;

    return database.executar(instrucaoSql, [funcao, idCargo]);
}

function cadastrar(funcao) {
    var instrucaoSql = `
        INSERT INTO cargo (funcao)
        VALUES (?);
    `;

    return database.executar(instrucaoSql, [funcao]);
}

function editar(idCargo, funcao) {
    var instrucaoSql = `
        UPDATE cargo
        SET funcao = ?
        WHERE id = ?;
    `;

    return database.executar(instrucaoSql, [funcao, idCargo]);
}

function excluir(idCargo) {
    var instrucaoSql = `
        DELETE FROM cargo
        WHERE id = ?
            AND NOT EXISTS (
                SELECT 1
                FROM usuario_cargo
                WHERE fk_cargo = ?
            );
    `;

    return database.executar(instrucaoSql, [idCargo, idCargo]);
}

function buscarCargoDoUsuario(idUsuario) {
    var instrucaoSql = `
        SELECT
            c.id,
            c.funcao
        FROM usuario AS u
        INNER JOIN usuario_cargo AS uc
            ON uc.fk_usuario = u.id
            AND uc.dtHr_inativacao IS NULL
        INNER JOIN cargo AS c
            ON c.id = uc.fk_cargo
        WHERE u.id = ?
            AND u.ativo = 1
        LIMIT 1;
    `;

    return database.executar(instrucaoSql, [idUsuario]);
}

module.exports = {
    listar,
    buscarPorId,
    buscarPorNome,
    buscarPorNomeDiferenteId,
    cadastrar,
    editar,
    excluir,
    buscarCargoDoUsuario
};
