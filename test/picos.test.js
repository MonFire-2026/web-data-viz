var test = require("node:test");
var assert = require("node:assert/strict");

var database = require("../src/database/config");
var picoModel = require("../src/models/picoModel");
var picoController = require("../src/controllers/picoController");

function criarResposta() {
    return {
        codigo: null,
        corpo: null,
        status: function (codigo) {
            this.codigo = codigo;
            return this;
        },
        json: function (corpo) {
            this.corpo = corpo;
            return this;
        },
        send: function (corpo) {
            this.corpo = corpo;
            return this;
        }
    };
}

test("model usa filtros parametrizados na consulta agregada", async function () {
    var executarOriginal = database.executar;
    var consultaRecebida;
    var valoresRecebidos;

    database.executar = function (consulta, valores) {
        consultaRecebida = consulta;
        valoresRecebidos = valores;
        return Promise.resolve([]);
    };

    try {
        await picoModel.buscarAgregados(2, 30, "CPU_USO");

        assert.match(consultaRecebida, /m\.fk_empresa = \?/);
        assert.match(consultaRecebida, /INTERVAL 30 DAY/);
        assert.match(consultaRecebida, /\(\? = '' OR tc\.codigo = \?\)/);
        assert.deepEqual(valoresRecebidos, [2, "CPU_USO", "CPU_USO"]);
    } finally {
        database.executar = executarOriginal;
    }
});

test("controller transforma agregados em respostas para a dashboard", async function () {
    var buscarOriginal = picoModel.buscarAgregados;
    picoModel.buscarAgregados = async function () {
        return [
            {
                data: "2026-12-01",
                diaSemana: 1,
                hora: 14,
                idMaquina: 2,
                nomeMaquina: "Servidor Financeiro",
                codigo: "CPU_USO",
                nivel: "CRITICO",
                quantidade: 5,
                ultimaOcorrencia: "2026-12-01T14:30:00"
            },
            {
                data: "2026-12-01",
                diaSemana: 1,
                hora: 14,
                idMaquina: 2,
                nomeMaquina: "Servidor Financeiro",
                codigo: "RAM_USO",
                nivel: "ATENCAO",
                quantidade: 3,
                ultimaOcorrencia: "2026-12-01T14:32:00"
            }
        ];
    };

    var resposta = criarResposta();

    try {
        await picoController.buscarResumo(
            { params: { idEmpresa: "2" }, query: { dias: "30" } },
            resposta
        );

        assert.equal(resposta.codigo, 200);
        assert.equal(resposta.corpo.kpis.leiturasForaNormal, 8);
        assert.equal(resposta.corpo.kpis.leiturasCriticas, 5);
        assert.equal(resposta.corpo.kpis.horarioMaisCritico, "14h–15h");
        assert.equal(resposta.corpo.kpis.maquinasAfetadas, 1);
        assert.equal(resposta.corpo.maquinas[0].nome, "Servidor Financeiro");
        assert.equal(resposta.corpo.componentes[0].nome, "CPU");
    } finally {
        picoModel.buscarAgregados = buscarOriginal;
    }
});

test("controller rejeita período não permitido", async function () {
    var resposta = criarResposta();

    await picoController.buscarResumo(
        { params: { idEmpresa: "2" }, query: { dias: "15" } },
        resposta
    );

    assert.equal(resposta.codigo, 400);
    assert.equal(resposta.corpo, "O período deve ser de 7, 30 ou 90 dias.");
});
