
var cargoModel = require("../models/cargoModel");

// Verifica o cargo de quem está fazendo a requisição
async function verificarPermissao(idUsuario) {
    if (!idUsuario) {
        return null;
    }

    var resultado = await cargoModel.buscarCargoDoUsuario(idUsuario);

    if (resultado.length == 0) {
        return null;
    }

    var idCargo = resultado[0].id;

    // Administrador (1) e Gerente (2) podem gerenciar cargos
    if (idCargo == 1 || idCargo == 2) {
        return idCargo;
    }

    return null;
}

// Listar cargos
async function listar(req, res) {
    try {
        var cargos = await cargoModel.listar();
        res.status(200).json(cargos);
    } catch (erro) {
        console.log(erro);
        res.status(500).json({ mensagem: "Erro ao listar cargos." });
    }
}

// Cadastrar cargo
async function cadastrar(req, res) {
    try {
        var idUsuario = req.body.idUsuario;
        var funcao = req.body.funcao;

        var permissao = await verificarPermissao(idUsuario);

        if (!permissao) {
            return res.status(403).json({
                mensagem: "Você não tem permissão para cadastrar cargos."
            });
        }

        if (!funcao || !funcao.trim()) {
            return res.status(400).json({
                mensagem: "Informe o nome do cargo."
            });
        }

        funcao = funcao.trim();

        var existente = await cargoModel.buscarPorNome(funcao);

        if (existente.length > 0) {
            return res.status(409).json({
                mensagem: "Já existe um cargo com esse nome."
            });
        }

        await cargoModel.cadastrar(funcao);

        res.status(201).json({
            mensagem: "Cargo cadastrado com sucesso!"
        });

    } catch (erro) {
        console.log(erro);
        res.status(500).json({ mensagem: "Erro ao cadastrar cargo." });
    }
}

// Editar cargo
async function editar(req, res) {
    try {
        var idUsuario = req.body.idUsuario;
        var idCargo = Number(req.params.id);
        var funcao = req.body.funcao;

        var permissao = await verificarPermissao(idUsuario);

        if (!permissao) {
            return res.status(403).json({
                mensagem: "Você não tem permissão para editar cargos."
            });
        }

        // Protege os quatro cargos originais
        if (idCargo <= 4) {
            return res.status(403).json({
                mensagem: "Os cargos originais não podem ser alterados."
            });
        }

        if (!funcao || !funcao.trim()) {
            return res.status(400).json({
                mensagem: "Informe o nome do cargo."
            });
        }

        var cargo = await cargoModel.buscarPorId(idCargo);

        if (cargo.length == 0) {
            return res.status(404).json({
                mensagem: "Cargo não encontrado."
            });
        }

        funcao = funcao.trim();

        var existente = await cargoModel.buscarPorNomeDiferenteId(funcao, idCargo);

        if (existente.length > 0) {
            return res.status(409).json({
                mensagem: "Já existe um cargo com esse nome."
            });
        }

        await cargoModel.editar(idCargo, funcao);

        res.status(200).json({
            mensagem: "Cargo atualizado com sucesso!"
        });

    } catch (erro) {
        console.log(erro);
        res.status(500).json({ mensagem: "Erro ao editar cargo." });
    }
}

// Excluir cargo
async function excluir(req, res) {
    try {
        var idUsuario = req.body.idUsuario;
        var idCargo = Number(req.params.id);

        var permissao = await verificarPermissao(idUsuario);

        if (!permissao) {
            return res.status(403).json({
                mensagem: "Você não tem permissão para excluir cargos."
            });
        }

        // Protege os quatro cargos originais
        if (idCargo <= 4) {
            return res.status(403).json({
                mensagem: "Os cargos originais não podem ser excluídos."
            });
        }

        var cargo = await cargoModel.buscarPorId(idCargo);

        if (cargo.length == 0) {
            return res.status(404).json({
                mensagem: "Cargo não encontrado."
            });
        }

        var resultado = await cargoModel.excluir(idCargo);

        if (resultado.affectedRows == 0) {
            return res.status(409).json({
                mensagem: "Não é possível remover este cargo porque há usuário(s) vinculado(s) a ele."
            });
        }

        res.status(200).json({
            mensagem: "Cargo excluído com sucesso!"
        });

    } catch (erro) {
        console.log(erro);
        res.status(500).json({ mensagem: "Erro ao excluir cargo." });
    }
}

module.exports = {
    listar,
    cadastrar,
    editar,
    excluir
};
