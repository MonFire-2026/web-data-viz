var picoModel = require("../models/picoModel");

var PERIODOS_PERMITIDOS = [1, 7, 30];
var CODIGOS_PERMITIDOS = ["CPU_USO", "RAM_USO", "DISCO_USO", "REDE_RECEBIDA", "REDE_ENVIADA"];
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

function lerIdsMaquinas(valor) {
    if (valor == null) return null;
    if (valor === "") return false;
    var partes = String(valor).split(",");
    var ids = partes.map(function (parte) {
        return /^\d+$/.test(parte) ? Number(parte) : NaN;
    });
    if (ids.some(function (id) { return !Number.isInteger(id) || id <= 0; })) return false;
    if (new Set(ids).size !== ids.length) return false;
    return ids;
}

function horarioMaisCritico(mapaCalor) {
    var horas = Array.from({ length: 24 }, function (_, hora) {
        return { hora: hora, quantidade: 0 };
    });
    mapaCalor.forEach(function (item) {
        horas[numero(item.hora)].quantidade += numero(item.quantidade);
    });
    horas.sort(function (a, b) { return b.quantidade - a.quantidade; });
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
    linhas.forEach(function (linha) {
        var quantidade = numero(linha.quantidade);
        var criticos = linha.nivel === "CRITICO" ? quantidade : 0;
        var diaSemana = numero(linha.diaSemana);
        var hora = numero(linha.hora);
        var idMaquina = numero(linha.idMaquina);
        acumular(mapaCalor, `${diaSemana}|${hora}`,
            { diaSemana: diaSemana, hora: hora, quantidade: 0, criticos: 0 }, quantidade, criticos);
        acumular(serieDiaria, linha.data,
            { data: linha.data, quantidade: 0, criticos: 0 }, quantidade, criticos);
        acumular(maquinas, idMaquina, {
            idMaquina: idMaquina, nome: linha.nomeMaquina, quantidade: 0, criticos: 0,
            ultimaOcorrencia: linha.ultimaOcorrencia
        }, quantidade, criticos);
        var maquina = maquinas.get(idMaquina);
        if (linha.ultimaOcorrencia > maquina.ultimaOcorrencia) maquina.ultimaOcorrencia = linha.ultimaOcorrencia;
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
        })
    };
}

function montarBoxplot(linhas) {
    var porMaquina = new Map();
    linhas.forEach(function (linha) {
        var item = porMaquina.get(Number(linha.idMaquina));
        if (!item) {
            item = {
                idMaquina: Number(linha.idMaquina), nome: linha.nome,
                codigo: linha.codigo, unidadeMedida: linha.unidadeMedida,
                quantidade: numero(linha.quantidade), q1: numero(linha.q1),
                mediana: numero(linha.mediana), q3: numero(linha.q3),
                bigodeInferior: numero(linha.bigodeInferior),
                bigodeSuperior: numero(linha.bigodeSuperior),
                limiteAtencao: linha.limiteAtencao == null ? null : numero(linha.limiteAtencao),
                limiteCritico: linha.limiteCritico == null ? null : numero(linha.limiteCritico),
                outliers: []
            };
            porMaquina.set(item.idMaquina, item);
        }
        if (linha.valorAtipico != null) item.outliers.push(numero(linha.valorAtipico));
    });
    return Array.from(porMaquina.values());
}

async function buscarResumo(req, res) {
    var idEmpresa = Number(req.params.idEmpresa);
    var dias = Number(req.query.dias || 30);
    var codigo = String(req.query.codigo || "CPU_USO").trim().toUpperCase();
    var idMaquinas = lerIdsMaquinas(req.query.idMaquinas);

    if (!Number.isInteger(idEmpresa) || idEmpresa <= 0) {
        return res.status(400).send("Informe uma empresa válida.");
    }
    if (!PERIODOS_PERMITIDOS.includes(dias)) {
        return res.status(400).send("O período deve ser de 24 horas, 7 ou 30 dias.");
    }
    if (idMaquinas === false) {
        return res.status(400).send("Informe IDs de máquinas positivos, sem repetição.");
    }
    if (!CODIGOS_PERMITIDOS.includes(codigo)) {
        return res.status(400).send("Informe uma métrica válida.");
    }

    try {
        if (!(await picoModel.validarEmpresa(idEmpresa))) {
            return res.status(400).send("A empresa informada não existe.");
        }
        if (idMaquinas && !(await picoModel.validarMaquinas(idEmpresa, idMaquinas))) {
            return res.status(400).send("Uma ou mais máquinas não pertencem à empresa ou não estão ativas.");
        }
        var resultados = await Promise.all([
            picoModel.buscarAgregados(idEmpresa, dias, codigo, idMaquinas),
            picoModel.buscarBoxplot(idEmpresa, dias, codigo, idMaquinas)
        ]);
        var agregacoes = montarAgregacoes(resultados[0]);
        var boxplot = montarBoxplot(resultados[1]);
        var total = agregacoes.mapaCalor.reduce(function (soma, item) { return soma + item.quantidade; }, 0);
        var criticos = agregacoes.mapaCalor.reduce(function (soma, item) { return soma + item.criticos; }, 0);

        return res.status(200).json({
            periodoDias: dias,
            idMaquinas: idMaquinas,
            componente: codigo,
            nomeComponente: NOMES_COMPONENTES[codigo],
            kpis: {
                leiturasForaNormal: total,
                leiturasCriticas: criticos,
                maquinasAfetadas: agregacoes.maquinas.length,
                horarioMaisCritico: horarioMaisCritico(agregacoes.mapaCalor)
            },
            mapaCalor: agregacoes.mapaCalor,
            serieDiaria: agregacoes.serieDiaria,
            maquinas: agregacoes.maquinas.slice(0, 5),
            boxplot: boxplot
        });
    } catch (erro) {
        console.error("Erro ao montar a dashboard de picos:", erro.message);
        return res.status(500).send("Não foi possível analisar os momentos de pico.");
    }
}

module.exports = { buscarResumo, lerIdsMaquinas, montarBoxplot };
