const BUILD = "sf-opencloud-v6";

const CHAVES_FILHOS = [
  "Children", "children",
  "Filhos", "filhos",
  "Itens", "itens",
  "Items", "items",
  "Objetos", "objetos",
  "Instancias", "instancias",
  "Instances", "instances"
];

const CHAVES_CLASSE = [
  "ClassName", "className",
  "Classe", "classe",
  "Class", "class",
  "TipoInstancia", "tipoInstancia"
];

function campo(objeto, nomes) {
  if (!objeto || typeof objeto !== "object") return undefined;

  for (const nome of nomes) {
    if (objeto[nome] !== undefined) return objeto[nome];
  }

  const chaves = Object.keys(objeto);

  for (const nome of nomes) {
    const chave = chaves.find(
      (k) => k.toLowerCase() === nome.toLowerCase()
    );

    if (chave && objeto[chave] !== undefined) {
      return objeto[chave];
    }
  }

  return undefined;
}

function desembrulhar(valor) {
  if (
    valor &&
    typeof valor === "object" &&
    !Array.isArray(valor)
  ) {
    const tipo = campo(valor, ["Tipo", "tipo", "Type", "type"]);
    const interno = campo(valor, ["Valor", "valor"]);

    if (tipo !== undefined && interno !== undefined) {
      return desembrulhar(interno);
    }
  }

  return valor;
}

function propriedadesDe(item) {
  return campo(item, [
    "Propriedades", "propriedades",
    "Properties", "properties"
  ]) || {};
}

function classeDe(item) {
  if (!item || typeof item !== "object" || Array.isArray(item)) {
    return "";
  }

  const propriedades = propriedadesDe(item);

  const classe =
    campo(item, CHAVES_CLASSE) ??
    campo(propriedades, CHAVES_CLASSE);

  return typeof classe === "string" ? classe : "";
}

function nomeDe(item) {
  if (!item || typeof item !== "object") return "";

  const propriedades = propriedadesDe(item);

  const nome =
    campo(item, ["Name", "name", "Nome", "nome"]) ??
    campo(propriedades, ["Name", "name", "Nome", "nome"]);

  return nome === undefined || nome === null ? "" : String(nome);
}

function prop(item, nomes, padrao) {
  const propriedades = propriedadesDe(item);

  let valor = campo(propriedades, nomes);

  if (valor === undefined) {
    valor = campo(item, nomes);
  }

  valor = desembrulhar(valor);

  return valor === undefined || valor === null ? padrao : valor;
}

function listaDe(valor) {
  if (Array.isArray(valor)) return valor;

  if (valor && typeof valor === "object") {
    if (classeDe(valor)) return [valor];
    return Object.values(valor);
  }

  return [];
}

function filhosDe(item) {
  if (Array.isArray(item)) return item;

  if (!item || typeof item !== "object") return [];

  const container = campo(item, CHAVES_FILHOS);

  if (container !== undefined) {
    return listaDe(container).filter(
      (filho) => filho && typeof filho === "object"
    );
  }

  // Também aceita um dicionário direto:
  // Workspace = { Baseplate = {...}, SpawnLocation = {...} }
  return Object.values(item).filter(
    (valor) =>
      valor &&
      typeof valor === "object" &&
      classeDe(valor)
  );
}

function esc(valor) {
  return String(valor ?? "")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function num(valor, padrao = 0) {
  const numero = Number(valor);
  return Number.isFinite(numero) ? numero : padrao;
}

function bool(valor, padrao = false) {
  if (valor === undefined || valor === null) return padrao;

  if (typeof valor === "string") {
    const texto = valor.toLowerCase();
    if (texto === "false" || texto === "0") return false;
    if (texto === "true" || texto === "1") return true;
  }

  return Boolean(valor);
}

function xyz(valor, padrao = [0, 0, 0]) {
  valor = desembrulhar(valor);

  let componentes;

  if (Array.isArray(valor)) {
    componentes = valor;
  } else if (typeof valor === "string") {
    componentes = valor.match(
      /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g
    );
  } else if (valor && typeof valor === "object") {
    const x = campo(valor, ["X", "x"]);
    const y = campo(valor, ["Y", "y"]);
    const z = campo(valor, ["Z", "z"]);

    if (x !== undefined || y !== undefined || z !== undefined) {
      return [
        num(x, padrao[0]),
        num(y, padrao[1]),
        num(z, padrao[2])
      ];
    }

    // Suporta tanto índices 0,1,2 quanto 1,2,3.
    const deslocamento = valor[0] !== undefined ? 0 : 1;

    componentes = [
      valor[deslocamento],
      valor[deslocamento + 1],
      valor[deslocamento + 2]
    ];
  }

  return [
    num(componentes?.[0], padrao[0]),
    num(componentes?.[1], padrao[1]),
    num(componentes?.[2], padrao[2])
  ];
}

function vector3Xml(nome, valor, padrao) {
  const [x, y, z] = xyz(valor, padrao);

  return `<Vector3 name="${nome}"><X>${x}</X><Y>${y}</Y><Z>${z}</Z></Vector3>`;
}

function cframeXml(valor) {
  valor = desembrulhar(valor);

  let componentes;

  if (Array.isArray(valor)) {
    componentes = valor;
  } else if (typeof valor === "string") {
    componentes = valor.match(
      /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g
    );
  }

  if (componentes && componentes.length >= 12) {
    const c = componentes.map((n) => num(n));

    return `<CoordinateFrame name="CFrame"><X>${c[0]}</X><Y>${c[1]}</Y><Z>${c[2]}</Z><R00>${c[3]}</R00><R01>${c[4]}</R01><R02>${c[5]}</R02><R10>${c[6]}</R10><R11>${c[7]}</R11><R12>${c[8]}</R12><R20>${c[9]}</R20><R21>${c[10]}</R21><R22>${c[11]}</R22></CoordinateFrame>`;
  }

  let posicao = valor;

  if (valor && typeof valor === "object" && !Array.isArray(valor)) {
    posicao = campo(valor, [
      "Position", "position",
      "Posicao", "posicao",
      "Pos", "pos"
    ]) || valor;
  }

  const [x, y, z] = xyz(posicao, [0, 0, 0]);

  return `<CoordinateFrame name="CFrame"><X>${x}</X><Y>${y}</Y><Z>${z}</Z><R00>1</R00><R01>0</R01><R02>0</R02><R10>0</R10><R11>1</R11><R12>0</R12><R20>0</R20><R21>0</R21><R22>1</R22></CoordinateFrame>`;
}

function rgb(valor, padrao = [0.64, 0.64, 0.64]) {
  let [r, g, b] = xyz(valor, padrao);

  if (r > 1 || g > 1 || b > 1) {
    r /= 255;
    g /= 255;
    b /= 255;
  }

  return [
    Math.max(0, Math.min(1, r)),
    Math.max(0, Math.min(1, g)),
    Math.max(0, Math.min(1, b))
  ];
}

function color3Xml(nome, valor, padrao = [1, 1, 1]) {
  const [r, g, b] = rgb(valor, padrao);

  return `<Color3 name="${nome}"><R>${r}</R><G>${g}</G><B>${b}</B></Color3>`;
}

function color3uint8Xml(valor) {
  const [r, g, b] = rgb(valor);

  const ri = Math.round(r * 255);
  const gi = Math.round(g * 255);
  const bi = Math.round(b * 255);

  const packed =
    (0xff000000 | (ri << 16) | (gi << 8) | bi) >>> 0;

  return `<Color3uint8 name="Color3uint8">${packed}</Color3uint8>`;
}

function assetUrl(valor) {
  const texto = String(valor ?? "");

  if (!texto) return "";
  if (/^\d+$/.test(texto)) return `rbxassetid://${texto}`;

  return texto;
}

function enumValor(valor, tabela, padrao) {
  if (typeof valor === "number") return valor;

  const texto = String(valor ?? "").split(".").pop();

  if (/^\d+$/.test(texto)) return Number(texto);

  return tabela[texto] ?? padrao;
}

const MATERIAIS = {
  Plastic: 256,
  SmoothPlastic: 272,
  Neon: 288,
  Wood: 512,
  WoodPlanks: 528,
  Marble: 784,
  Slate: 800,
  Concrete: 816,
  Granite: 832,
  Brick: 848,
  Pebble: 864,
  Cobblestone: 880,
  Rock: 896,
  Sandstone: 912,
  Basalt: 928,
  CrackedLava: 944,
  Limestone: 960,
  Pavement: 976,
  CorrodedMetal: 1040,
  DiamondPlate: 1056,
  Foil: 1072,
  Metal: 1088,
  Grass: 1280,
  Sand: 1296,
  Fabric: 1312,
  Ice: 1536,
  Glass: 1568,
  ForceField: 1584
};

const FORMAS = {
  Ball: 0,
  Block: 1,
  Cylinder: 2
};

const FACES = {
  Right: 0,
  Top: 1,
  Back: 2,
  Left: 3,
  Bottom: 4,
  Front: 5
};

let proximoReferent = 100;
let totalItensXml = 0;

function serializarItem(item) {
  const classe = classeDe(item);

  if (!classe || !/^[A-Za-z][A-Za-z0-9_]*$/.test(classe)) {
    return "";
  }

  // Terrain não pode ser recriado sem os chunks binários reais.
  // Camera é recriada automaticamente pelo lugar.
  if (classe === "Terrain" || classe === "Camera") {
    return "";
  }

  const p = (nomes, padrao) => prop(item, nomes, padrao);
  const nome = p(["Name", "Nome", "name", "nome"], classe);

  let propriedades =
    `<string name="Name">${esc(nome)}</string>`;

  const baseParts = [
    "Part",
    "SpawnLocation",
    "WedgePart",
    "CornerWedgePart",
    "TrussPart",
    "Seat",
    "VehicleSeat",
    "MeshPart"
  ];

  if (baseParts.includes(classe)) {
    propriedades += `<bool name="Anchored">${bool(p(["Anchored", "Anclada"], true), true)}</bool>`;
    propriedades += `<bool name="CanCollide">${bool(p(["CanCollide"], true), true)}</bool>`;
    propriedades += `<bool name="CastShadow">${bool(p(["CastShadow"], true), true)}</bool>`;
    propriedades += `<float name="Transparency">${num(p(["Transparency", "Transparencia"], 0))}</float>`;
    propriedades += `<float name="Reflectance">${num(p(["Reflectance"], 0))}</float>`;

    propriedades += `<token name="Material">${enumValor(
      p(["Material"], "Plastic"),
      MATERIAIS,
      256
    )}</token>`;

    // Superfícies lisas, sem studs.
    for (const face of [
      "TopSurface",
      "BottomSurface",
      "FrontSurface",
      "BackSurface",
      "LeftSurface",
      "RightSurface"
    ]) {
      propriedades += `<token name="${face}">0</token>`;
    }

    if (classe === "Part") {
      propriedades += `<token name="shape">${enumValor(
        p(["Shape", "Forma"], "Block"),
        FORMAS,
        1
      )}</token>`;
    }

    // "size" minúsculo é o nome usado no RBXLX.
    propriedades += vector3Xml(
      "size",
      p(["Size", "Tamanho", "size"], null),
      [4, 1, 2]
    );

    propriedades += cframeXml(
      p(["CFrame", "cframe"], null)
    );

    propriedades += color3uint8Xml(
      p(["Color", "Cor", "color"], null)
    );

    if (classe === "SpawnLocation") {
      propriedades += `<bool name="Enabled">${bool(p(["Enabled"], true), true)}</bool>`;
      propriedades += `<bool name="Neutral">${bool(p(["Neutral"], true), true)}</bool>`;
      propriedades += `<int name="Duration">${Math.round(num(p(["Duration"], 0)))}</int>`;
    }

    if (classe === "MeshPart") {
      propriedades += `<Content name="MeshId"><url>${esc(
        assetUrl(p(["MeshId"], ""))
      )}</url></Content>`;

      propriedades += `<Content name="TextureID"><url>${esc(
        assetUrl(p(["TextureID", "TextureId"], ""))
      )}</url></Content>`;
    }
  } else if (
    classe === "Script" ||
    classe === "LocalScript" ||
    classe === "ModuleScript"
  ) {
    propriedades += `<ProtectedString name="Source">${esc(
      p(["Source", "source", "Codigo", "CodigoFonte"], "")
    )}</ProtectedString>`;

    if (classe !== "ModuleScript") {
      propriedades += `<bool name="Disabled">${bool(
        p(["Disabled"], false)
      )}</bool>`;
    }
  } else if (classe === "Decal" || classe === "Texture") {
    propriedades += `<Content name="Texture"><url>${esc(
      assetUrl(p(["Texture"], ""))
    )}</url></Content>`;

    propriedades += `<token name="Face">${enumValor(
      p(["Face"], "Front"),
      FACES,
      5
    )}</token>`;

    propriedades += `<float name="Transparency">${num(
      p(["Transparency"], 0)
    )}</float>`;
  } else if (classe === "SpecialMesh") {
    propriedades += `<Content name="MeshId"><url>${esc(
      assetUrl(p(["MeshId"], ""))
    )}</url></Content>`;

    propriedades += `<Content name="TextureId"><url>${esc(
      assetUrl(p(["TextureId"], ""))
    )}</url></Content>`;

    propriedades += vector3Xml(
      "Scale",
      p(["Scale"], null),
      [1, 1, 1]
    );
  } else if (
    classe === "PointLight" ||
    classe === "SpotLight" ||
    classe === "SurfaceLight"
  ) {
    propriedades += `<float name="Brightness">${num(p(["Brightness"], 1))}</float>`;
    propriedades += `<float name="Range">${num(p(["Range"], 16))}</float>`;
    propriedades += color3Xml("Color", p(["Color"], null));
    propriedades += `<bool name="Enabled">${bool(p(["Enabled"], true), true)}</bool>`;
  } else if (classe === "Atmosphere") {
    propriedades += `<float name="Density">${num(p(["Density"], 0.3))}</float>`;
    propriedades += `<float name="Offset">${num(p(["Offset"], 0.25))}</float>`;
    propriedades += `<float name="Glare">${num(p(["Glare"], 0))}</float>`;
    propriedades += `<float name="Haze">${num(p(["Haze"], 0))}</float>`;
    propriedades += color3Xml("Color", p(["Color"], null));
    propriedades += color3Xml("Decay", p(["Decay"], null));
  } else if (classe === "Sky") {
    for (const property of [
      "SkyboxBk",
      "SkyboxDn",
      "SkyboxFt",
      "SkyboxLf",
      "SkyboxRt",
      "SkyboxUp",
      "MoonTextureId",
      "SunTextureId"
    ]) {
      propriedades += `<Content name="${property}"><url>${esc(
        assetUrl(p([property], ""))
      )}</url></Content>`;
    }

    propriedades += `<float name="MoonAngularSize">${num(p(["MoonAngularSize"], 11))}</float>`;
    propriedades += `<float name="SunAngularSize">${num(p(["SunAngularSize"], 21))}</float>`;
    propriedades += `<int name="StarCount">${Math.round(num(p(["StarCount"], 3000)))}</int>`;
  } else if (classe === "StringValue") {
    propriedades += `<string name="Value">${esc(p(["Value"], ""))}</string>`;
  } else if (classe === "NumberValue") {
    propriedades += `<double name="Value">${num(p(["Value"], 0))}</double>`;
  } else if (classe === "IntValue") {
    propriedades += `<int name="Value">${Math.round(num(p(["Value"], 0)))}</int>`;
  } else if (classe === "BoolValue") {
    propriedades += `<bool name="Value">${bool(p(["Value"], false))}</bool>`;
  } else if (classe === "Sound") {
    propriedades += `<Content name="SoundId"><url>${esc(
      assetUrl(p(["SoundId"], ""))
    )}</url></Content>`;

    propriedades += `<float name="Volume">${num(p(["Volume"], 0.5))}</float>`;
    propriedades += `<bool name="Looped">${bool(p(["Looped"], false))}</bool>`;
  }

  let filhosXml = "";

  for (const filho of filhosDe(item)) {
    filhosXml += serializarItem(filho);
  }

  totalItensXml += 1;

  return `<Item class="${esc(classe)}" referent="RBX${proximoReferent++}"><Properties>${propriedades}</Properties>${filhosXml}</Item>`;
}

function encontrarServico(fontes, nomeServico) {
  for (const fonte of fontes) {
    if (!fonte || typeof fonte !== "object") continue;

    if (!Array.isArray(fonte)) {
      const direto = campo(fonte, [nomeServico]);
      if (direto !== undefined) return direto;
    }

    const candidatos = Array.isArray(fonte)
      ? fonte
      : Object.values(fonte);

    const encontrado = candidatos.find((servico) => {
      if (!servico || typeof servico !== "object") return false;

      const identificador = campo(servico, [
        "Servico", "servico",
        "Service", "service"
      ]);

      return (
        classeDe(servico).toLowerCase() === nomeServico.toLowerCase() ||
        nomeDe(servico).toLowerCase() === nomeServico.toLowerCase() ||
        String(identificador ?? "").toLowerCase() === nomeServico.toLowerCase()
      );
    });

    if (encontrado) return encontrado;
  }

  return null;
}

function resumoServicos(servicos) {
  if (Array.isArray(servicos)) {
    return {
      tipo: "array",
      quantidade: servicos.length,
      amostra: servicos.slice(0, 12).map((servico) => ({
        classe: classeDe(servico),
        nome: nomeDe(servico),
        chaves: servico && typeof servico === "object"
          ? Object.keys(servico).slice(0, 15)
          : []
      }))
    };
  }

  if (servicos && typeof servicos === "object") {
    return {
      tipo: "objeto",
      chaves: Object.keys(servicos).slice(0, 30),
      amostra: Object.entries(servicos).slice(0, 12).map(
        ([chave, servico]) => ({
          chave,
          classe: classeDe(servico),
          nome: nomeDe(servico),
          chavesInternas:
            servico && typeof servico === "object"
              ? Object.keys(servico).slice(0, 15)
              : []
        })
      )
    };
  }

  return { tipo: typeof servicos };
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({
      sucesso: false,
      build: BUILD,
      erro: "Método não permitido."
    });
  }

  try {
    const raw =
      typeof req.body === "string"
        ? JSON.parse(req.body)
        : (req.body || {});

    const universeId = String(
      raw.universeId || raw.UniverseId || ""
    ).trim();

    const placeId = String(
      raw.placeId || raw.PlaceId || ""
    ).trim();

    const apiKey = String(
      raw.apiKey || raw.ApiKey || ""
    ).trim();

    if (
      !/^\d+$/.test(universeId) ||
      !/^\d+$/.test(placeId) ||
      !apiKey
    ) {
      return res.status(400).json({
        sucesso: false,
        build: BUILD,
        erro: "universeId, placeId ou apiKey inválidos."
      });
    }

    const mapData = raw.dadosMapa || raw.mapData || raw;

    const servicos =
      campo(mapData, ["Servicos", "servicos", "Services", "services"]);

    // Procura primeiro em Servicos e depois na raiz.
    const fontes = [servicos, mapData].filter(Boolean);

    const nomesServicos = [
      "Workspace",
      "Lighting",
      "ReplicatedStorage",
      "ReplicatedFirst",
      "ServerScriptService",
      "ServerStorage",
      "StarterGui",
      "StarterPack",
      "StarterPlayer",
      "SoundService",
      "Teams"
    ];

    proximoReferent = 100;
    totalItensXml = 0;

    let itensWorkspace = 0;
    let xmlServicos = "";
    const diagnosticoServicos = {};

    for (let i = 0; i < nomesServicos.length; i++) {
      const nomeServico = nomesServicos[i];
      const servico = encontrarServico(fontes, nomeServico);
      const filhos = filhosDe(servico);

      const antes = totalItensXml;
      let filhosXml = "";

      for (const filho of filhos) {
        filhosXml += serializarItem(filho);
      }

      const quantidade = totalItensXml - antes;

      diagnosticoServicos[nomeServico] = {
        encontrado: servico !== null,
        filhosLidos: filhos.length,
        itensXml: quantidade
      };

      if (nomeServico === "Workspace") {
        itensWorkspace = quantidade;
      }

      const obrigatorio =
        nomeServico === "Workspace" ||
        nomeServico === "Lighting";

      if (!obrigatorio && quantidade === 0) {
        continue;
      }

      let propriedadesServico =
        `<string name="Name">${nomeServico}</string>`;

      if (nomeServico === "Workspace") {
        propriedadesServico +=
          `<bool name="FilteringEnabled">true</bool>`;
      }

      xmlServicos +=
        `<Item class="${nomeServico}" referent="RBX_SERVICE_${i}">` +
        `<Properties>${propriedadesServico}</Properties>` +
        filhosXml +
        `</Item>`;
    }

    // Não chama a Open Cloud com um Workspace vazio.
    if (itensWorkspace === 0) {
      return res.status(400).json({
        sucesso: false,
        build: BUILD,
        erro:
          "Nenhum objeto válido foi extraído de Servicos/Workspace. " +
          "A Roblox não foi chamada.",
        debug: {
          wsCount: 0,
          servicos: resumoServicos(servicos),
          leitura: diagnosticoServicos
        }
      });
    }

    const xml = `<?xml version="1.0" encoding="utf-8"?>
<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">
<External>null</External>
<External>nil</External>
${xmlServicos}
</roblox>`;

    const arquivo = Buffer.from(xml, "utf8");

    const url =
      `https://apis.roblox.com/universes/v1/${universeId}` +
      `/places/${placeId}/versions?versionType=Published`;

    // Upload documentado do arquivo inteiro, sem converter para JSON.
    const respostaRoblox = await fetch(url, {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/octet-stream",
        "Accept": "application/json"
      },
      body: arquivo
    });

    const textoResposta = await respostaRoblox.text();

    if (!respostaRoblox.ok) {
      return res.status(respostaRoblox.status).json({
        sucesso: false,
        build: BUILD,
        robloxStatus: respostaRoblox.status,
        erro:
          `Roblox Open Cloud HTTP ${respostaRoblox.status}: ` +
          textoResposta.slice(0, 2000),
        debug: {
          wsCount: itensWorkspace,
          totalItensXml,
          xmlBytes: arquivo.byteLength,
          leitura: diagnosticoServicos
        }
      });
    }

    let dadosResposta;

    try {
      dadosResposta = JSON.parse(textoResposta);
    } catch {
      dadosResposta = textoResposta;
    }

    return res.status(200).json({
      sucesso: true,
      build: BUILD,
      mensagem: "Mapa publicado com sucesso.",
      wsCount: itensWorkspace,
      totalItensXml,
      respostaRoblox: dadosResposta
    });
  } catch (erro) {
    return res.status(500).json({
      sucesso: false,
      build: BUILD,
      erro: String(erro?.message || erro)
    });
  }
}
