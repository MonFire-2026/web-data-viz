
var listaCargos = [];
var idCargoParaExcluir = null;

var idUsuarioAtual = Number(sessionStorage.getItem("ID_USUARIO"));
var idCargoUsuarioAtual = Number(sessionStorage.getItem("ID_CARGO"));

var podeGerenciarCargos =
    idCargoUsuarioAtual === 1 || idCargoUsuarioAtual === 2;

// Elementos da página
var corpoTabela = document.getElementById("corpo_tabela_cargos");
var formulario = document.getElementById("form_cadastro_cargo");
var campoNome = document.getElementById("nome_cargo_input");
var campoIdEdicao = document.getElementById("id_cargo_edicao");

var conteudoCadastro = document.getElementById("conteudo_cadastro_cargo");
var botaoAbrirCadastro = document.getElementById("botao_abrir_cadastro");
var botaoCancelar = document.getElementById("botao_cancelar_cadastro");

var mensagemCadastro = document.getElementById("mensagem_cadastro_cargo");
var mensagemOperacao = document.getElementById("mensagem_cargos");

var dialogoExclusao = document.getElementById("confirmacao_exclusao_cargo");

// Inicialização
document.addEventListener("DOMContentLoaded", function () {

    configurarPermissoes();
    configurarFormulario();
    configurarOrdenacao();
    configurarExclusao();

    listarCargos();
});

// Permissões visuais
function configurarPermissoes() {

    var cadastro = document.getElementById("cadastro-cargo");

    if (!podeGerenciarCargos) {
        cadastro.hidden = true;
    }
}

// Abrir e fechar formulário
botaoAbrirCadastro.addEventListener("click", function () {

    var estaAberto = !conteudoCadastro.hidden;

    conteudoCadastro.hidden = estaAberto;

    botaoAbrirCadastro.setAttribute("aria-expanded", String(!estaAberto));

    botaoAbrirCadastro.querySelector(".icone-toggle").textContent =
        estaAberto ? "+" : "−";

});

botaoCancelar.addEventListener("click", function () {
    limparFormulario();
    fecharFormulario();
});

function fecharFormulario() {

    conteudoCadastro.hidden = true;

    botaoAbrirCadastro.setAttribute("aria-expanded", "false");

    botaoAbrirCadastro.querySelector(".icone-toggle").textContent = "+";
}

function abrirFormulario() {

    conteudoCadastro.hidden = false;

    botaoAbrirCadastro.setAttribute("aria-expanded", "true");

    botaoAbrirCadastro.querySelector(".icone-toggle").textContent = "−";

    campoNome.focus();
}

// Configuração do formulário
function configurarFormulario() {

    formulario.addEventListener("submit", async function (evento) {

        evento.preventDefault();

        var funcao = campoNome.value.trim();
        var idEdicao = campoIdEdicao.value;

        if (!podeGerenciarCargos) {
            mostrarMensagemCadastro("Você não tem permissão para realizar esta operação.", "erro");
            return;
        }

        if (funcao === "") {
            mostrarMensagemCadastro("Informe o nome do cargo.", "erro");
            campoNome.focus();
            return;
        }

        if (funcao.length > 50) {
            mostrarMensagemCadastro("O nome do cargo deve ter no máximo 50 caracteres.", "erro");
            return;
        }

        var url = idEdicao
            ? "/cargos/editar/" + idEdicao
            : "/cargos/cadastrar";

        var metodo = idEdicao ? "PUT" : "POST";

        try {

            var resposta = await fetch(url, {
                method: metodo,
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    idUsuario: idUsuarioAtual,
                    funcao: funcao
                })
            });

            var dados = await resposta.json();

            if (!resposta.ok) {
                mostrarMensagemCadastro(
                    dados.mensagem || "Não foi possível salvar o cargo.",
                    "erro"
                );
                return;
            }

            mostrarMensagemCadastro(dados.mensagem, "sucesso");

            limparFormulario();
            fecharFormulario();

            await listarCargos();

        } catch (erro) {

            console.error("Erro ao salvar cargo:", erro);

            mostrarMensagemCadastro(
                "Não foi possível conectar ao servidor.",
                "erro"
            );
        }

    });

}

function limparFormulario() {

    formulario.reset();
    campoIdEdicao.value = "";

    document.getElementById("titulo-cadastro-cargo").textContent =
        "Cadastrar novo cargo";

    document.getElementById("botao_salvar_cargo").textContent =
        "Cadastrar cargo";

    mensagemCadastro.hidden = true;
    mensagemCadastro.textContent = "";
    mensagemCadastro.className = "mensagem-cadastro-usuario";
}

function mostrarMensagemCadastro(texto, tipo) {

    mensagemCadastro.textContent = texto;
    mensagemCadastro.className =
        "mensagem-cadastro-usuario " + tipo;

    mensagemCadastro.hidden = false;
}

// Buscar cargos no banco
async function listarCargos() {

    corpoTabela.innerHTML = `
        <tr>
            <td colspan="5" class="estado-vazio-usuarios">
                Carregando cargos...
            </td>
        </tr>
    `;

    try {

        var resposta = await fetch("/cargos/listar");

        if (!resposta.ok) {
            throw new Error("Erro ao consultar os cargos.");
        }

        listaCargos = await resposta.json();

        atualizarIndicadores();
        ordenarCargos();
        mostrarMensagemOperacao("");

    } catch (erro) {

        console.error("Erro ao listar cargos:", erro);

        corpoTabela.innerHTML = `
            <tr>
                <td colspan="5" class="estado-vazio-usuarios">
                    Não foi possível carregar os cargos.
                </td>
            </tr>
        `;

        mostrarMensagemOperacao("Erro ao carregar os cargos.");
    }
}

// Indicadores calculados com os dados reais do banco
function atualizarIndicadores() {

    var total = listaCargos.length;

    var comUsuarios = listaCargos.filter(function (cargo) {
        return Number(cargo.usuariosAtivos) > 0;
    }).length;

    var semUsuarios = total - comUsuarios;

    document.getElementById("total_cargos").textContent = total;

    document.getElementById("cargos_com_usuarios").textContent =
        comUsuarios;

    document.getElementById("cargos_sem_usuarios").textContent =
        semUsuarios;
}

// Ordenação
function configurarOrdenacao() {

    document.getElementById("ordenacao_cargos")
        .addEventListener("change", ordenarCargos);

    document.getElementById("direcao_ordenacao_cargos")
        .addEventListener("click", function () {

            var botao = this;
            var crescente = botao.getAttribute("aria-pressed") !== "true";

            botao.setAttribute("aria-pressed", String(!crescente));

            botao.innerHTML = crescente
                ? '<span aria-hidden="true">↑</span> Crescente'
                : '<span aria-hidden="true">↓</span> Decrescente';

            botao.setAttribute(
                "aria-label",
                crescente
                    ? "Alterar para ordem decrescente"
                    : "Alterar para ordem crescente"
            );

            ordenarCargos();
        });
}

function ordenarCargos() {

    var campo = document.getElementById("ordenacao_cargos").value;

    var crescente =
        document.getElementById("direcao_ordenacao_cargos")
            .getAttribute("aria-pressed") !== "true";

    var cargosOrdenados = [...listaCargos];

    cargosOrdenados.sort(function (a, b) {

        var valorA = a[campo];
        var valorB = b[campo];

        if (campo === "funcao") {
            return crescente
                ? String(valorA).localeCompare(String(valorB), "pt-BR")
                : String(valorB).localeCompare(String(valorA), "pt-BR");
        }

        return crescente
            ? Number(valorA) - Number(valorB)
            : Number(valorB) - Number(valorA);
    });

    renderizarTabela(cargosOrdenados);
}

// Montar tabela com os registros do banco
function renderizarTabela(cargos) {

    corpoTabela.innerHTML = "";

    if (cargos.length === 0) {

        corpoTabela.innerHTML = `
            <tr>
                <td colspan="5" class="estado-vazio-usuarios">
                    Nenhum cargo cadastrado.
                </td>
            </tr>
        `;

        document.getElementById("resumo_resultados_cargos").textContent =
            "Nenhum cargo encontrado.";

        return;
    }

    cargos.forEach(function (cargo) {

        var linha = document.createElement("tr");

        var original = Number(cargo.id) >= 1 &&
            Number(cargo.id) <= 4;

        var acoes = original || !podeGerenciarCargos
            ? '<span class="acoes-indisponiveis">—</span>'
            : `
                <div class="acoes-cargo">
                    <button class="botao-editar-cargo"
                        data-acao="editar" data-id="${Number(cargo.id)}">
                        Editar
                    </button>

                    <button class="botao-excluir-cargo"
                        data-acao="excluir" data-id="${Number(cargo.id)}">
                        Excluir
                    </button>
                </div>
            `;

        linha.innerHTML = `
            <td>${escaparHTML(cargo.funcao)}</td>
            <td>${Number(cargo.usuariosAtivos) || 0}</td>
            <td>${Number(cargo.usuariosHistorico) || 0}</td>
            <td>
                <span class="tipo-cargo ${original ? "tipo-original" : "tipo-personalizado"}">
                    ${original ? "Original" : "Personalizado"}
                </span>
            </td>
            <td>${acoes}</td>
        `;

        corpoTabela.appendChild(linha);
    });

    document.getElementById("resumo_resultados_cargos").textContent =
        "Exibindo " + cargos.length + " cargo(s).";
}

// Evita inserir texto do banco como HTML executável
function escaparHTML(valor) {

    return String(valor ?? "").replace(/[&<>"']/g, function (caractere) {

        var caracteres = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        };

        return caracteres[caractere];
    });
}

// Ações de edição e exclusão
corpoTabela.addEventListener("click", function (evento) {

    var botao = evento.target.closest("button[data-acao]");

    if (!botao) {
        return;
    }

    var idCargo = Number(botao.dataset.id);

    if (botao.dataset.acao === "editar") {
        prepararEdicao(idCargo);
    }

    if (botao.dataset.acao === "excluir") {
        prepararExclusao(idCargo);
    }

});

// Preparar edição
function prepararEdicao(idCargo) {

    var cargo = listaCargos.find(function (item) {
        return Number(item.id) === idCargo;
    });

    if (!cargo || !podeGerenciarCargos || idCargo <= 4) {
        return;
    }

    campoIdEdicao.value = cargo.id;
    campoNome.value = cargo.funcao;

    document.getElementById("titulo-cadastro-cargo").textContent =
        "Editar cargo";

    document.getElementById("botao_salvar_cargo").textContent =
        "Salvar alterações";

    mensagemCadastro.hidden = true;

    abrirFormulario();
}

// Preparar exclusão
function configurarExclusao() {

    document.getElementById("botao_confirmar_exclusao_cargo")
        .addEventListener("click", excluirCargo);

}

function prepararExclusao(idCargo) {

    var cargo = listaCargos.find(function (item) {
        return Number(item.id) === idCargo;
    });

    if (!cargo || !podeGerenciarCargos || idCargo <= 4) {
        return;
    }

    idCargoParaExcluir = idCargo;

    document.getElementById("cargo_confirmacao_exclusao").textContent =
        cargo.funcao;

    dialogoExclusao.showModal();
}

// Excluir cargo no banco
async function excluirCargo() {

    if (!idCargoParaExcluir) {
        return;
    }

    try {

        var resposta = await fetch(
            "/cargos/excluir/" + idCargoParaExcluir,
            {
                method: "DELETE",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    idUsuario: idUsuarioAtual
                })
            }
        );

        var dados = await resposta.json();

        if (!resposta.ok) {
            mostrarMensagemOperacao(
                dados.mensagem || "Não foi possível excluir o cargo.",
                "erro"
            );
            dialogoExclusao.close();
            return;
        }

        dialogoExclusao.close();
        idCargoParaExcluir = null;

        mostrarMensagemOperacao(dados.mensagem);

        await listarCargos();

    } catch (erro) {

        console.error("Erro ao excluir cargo:", erro);

        mostrarMensagemOperacao("Não foi possível conectar ao servidor.");

        dialogoExclusao.close();
    }
}

function mostrarMensagemOperacao(texto, tipo) {

    mensagemOperacao.textContent = texto;
    mensagemOperacao.classList.toggle("erro", tipo == "erro");
    mensagemOperacao.setAttribute("role", tipo == "erro" ? "alert" : "status");
}
