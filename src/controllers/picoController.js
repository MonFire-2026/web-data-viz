var picoModel = require("../models/picoModel");

var PERIODOS_PERMITIDOS = [1, 7, 30];
var CODIGOS_PERMITIDOS = [
    "",
    "CPU_USO",
    "RAM_USO",
    "DISCO_USO",
    "REDE_RECEBIDA",
    "REDE_ENVIADA"
];

var NOMES_COMPONENTES = {
    CPU_USO: "CPU",
    RAM_USO: "RAM",
    DISCO_USO: "Disco",
    REDE_RECEBIDA: "Rede recebida",
    REDE_ENVIADA: "Rede enviada"
};

function numero(valor) {
    var convertido = Number(valor);
    return Number.isFinite(convertido) ? convertido : 0;
}

function horarioMaisCritico(mapaCalor) {
    var horas = Array.from({ length: 24 }, function (_, hora) {
        return { hora, quantidade: 0 };
    });

    mapaCalor.forEach(function (item) {
        horas[numero(item.hora)].quantidade += numero(item.quantidade);
    });

    horas.sort(function (a, b) {
        return b.quantidade - a.quantidade;
    });

    if (!horas[0].quantidade) return "Sem ocorrências";

    var inicio = String(horas[0].hora).padStart(2, "0");
    var fim = String((horas[0].hora + 1) % 24).padStart(2, "0");
    return `${inicio}h–${fim}h`;
}

function acumular(mapa, chave, dadosIniciais, quantidade, criticos) {
    var atual = mapa.get(chave) || dadosIniciais;
    atual.quantidade += quantidade;
    atual.criticos += criticos;
    mapa.set(chave, atual);
}

function montarAgregacoes(linhas) {
    var mapaCalor = new Map();
    var serieDiaria = new Map();
    var maquinas = new Map();
    var componentes = new Map();

    linhas.forEach(function (linha) {
        var quantidade = numero(linha.quantidade);
        var criticos = linha.nivel == "CRITICO" ? quantidade : 0;
        var diaSemana = numero(linha.diaSemana);
        var hora = numero(linha.hora);
        var idMaquina = numero(linha.idMaquina);

        acumular(
            mapaCalor,
            `${diaSemana}|${hora}`,
            { diaSemana, hora, quantidade: 0, criticos: 0 },
            quantidade,
            criticos
        );
        acumular(
            serieDiaria,
            linha.data,
            { data: linha.data, quantidade: 0, criticos: 0 },
            quantidade,
            criticos
        );
        acumular(
            maquinas,
            idMaquina,
            {
                idMaquina,
                nome: linha.nomeMaquina,
                quantidade: 0,
                criticos: 0,
                ultimaOcorrencia: linha.ultimaOcorrencia
            },
            quantidade,
            criticos
        );
        acumular(
            componentes,
            linha.codigo,
            {
                codigo: linha.codigo,
                nome: NOMES_COMPONENTES[linha.codigo] || linha.codigo,
                quantidade: 0,
                criticos: 0
            },
            quantidade,
            criticos
        );

        var maquina = maquinas.get(idMaquina);
        if (linha.ultimaOcorrencia > maquina.ultimaOcorrencia) {
            maquina.ultimaOcorrencia = linha.ultimaOcorrencia;
        }
    });

    return {
        mapaCalor: Array.from(mapaCalor.values()).sort(function (a, b) {
            return a.diaSemana - b.diaSemana || a.hora - b.hora;
        }),
        serieDiaria: Array.from(serieDiaria.values()).sort(function (a, b) {
            return a.data.localeCompare(b.data);
        }),
        maquinas: Array.from(maquinas.values()).sort(function (a, b) {
            return b.quantidade - a.quantidade || b.criticos - a.criticos;
        }),
        componentes: Array.from(componentes.values()).sort(function (a, b) {
            return b.quantidade - a.quantidade || b.criticos - a.criticos;
        })
    };
}

async function buscarResumo(req, res) {
    var idEmpresa = Number(req.params.idEmpresa);
    var dias = Number(req.query.dias || 30);
    var idMaquina = Number(req.query.idMaquina || 0);
    var codigo = String(req.query.codigo || "").trim().toUpperCase();

    if (!Number.isInteger(idEmpresa) || idEmpresa <= 0) {
        return res.status(400).send("Informe uma empresa válida.");
    }

    if (!PERIODOS_PERMITIDOS.includes(dias)) {
        return res.status(400).send("O período deve ser de 24 horas, 7 ou 30 dias.");
    }

    if (!Number.isInteger(idMaquina) || idMaquina < 0) {
        return res.status(400).send("Informe uma máquina válida.");
    }

    if (!CODIGOS_PERMITIDOS.includes(codigo)) {
        return res.status(400).send("Informe um componente válido.");
    }

    try {
        var linhas = await picoModel.buscarAgregados(idEmpresa, dias, codigo, idMaquina);
        var agregacoes = montarAgregacoes(linhas);
        var mapaCalor = agregacoes.mapaCalor;
        var serieDiaria = agregacoes.serieDiaria;
        var maquinas = agregacoes.maquinas;
        var componentes = agregacoes.componentes;

        var total = mapaCalor.reduce(function (soma, item) {
            return soma + item.quantidade;
        }, 0);
        var criticos = mapaCalor.reduce(function (soma, item) {
            return soma + item.criticos;
        }, 0);

        return res.status(200).json({
            periodoDias: dias,
            idMaquina: idMaquina || null,
            componente: codigo || "TODOS",
            kpis: {
                leiturasForaNormal: total,
                leiturasCriticas: criticos,
                maquinasAfetadas: maquinas.length,
                horarioMaisCritico: horarioMaisCritico(mapaCalor)
            },
            mapaCalor,
            serieDiaria,
            maquinas: maquinas.slice(0, 5),
            componentes
        });
    } catch (erro) {
        console.error("Erro ao montar a dashboard de picos:", erro.message);
        return res.status(500).send("Não foi possível analisar os momentos de pico.");
    }
}

module.exports = {
    buscarResumo
};
