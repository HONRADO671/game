function montarXml(mapData) {
  let refId = 0;
  const ignorados = {};
  const item = (classe, props, filhos = "") =>
    `<Item class="${classe}" referent="RBX${refId++}"><Properties>${props}</Properties>${filhos}</Item>`;

  const esc = (s) => String(s ?? "")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&apos;");

  const num = (v, def = 0) => {
    if (v === null || v === undefined || v === "") return def;
    const n = Number(v);
    return Number.isFinite(n) ? n : def;
  };

  // ============================================================
  // CONVERSOR UNIVERSAL: aceita QUALQUER propriedade do API-Dump
  // ============================================================
  const formatValue = (nome, v) => {
    if (!v || typeof v !== "object" || v.Tipo === undefined) return "";
    const t = v.Tipo;
    
    // Números: usa int ou float dependendo do nome
    if (t === "number") {
      const valor = num(v.Valor);
      // Detecta se deve ser int ou float
      if (["ZIndex", "BorderSizePixel", "TextSize", "LightEmission", "StarCount",
           "MoonAngularSize", "SunAngularSize", "FacetCount", "Detail",
           "MaxHealth", "WalkSpeed", "JumpPower", "HealthDisplayDistance",
           "NameDisplayDistance", "CameraMode", "CameraOffset"].includes(nome)) {
        return `<int name="${nome}">${Math.round(valor)}</int>`;
      }
      return `<float name="${nome}">${valor}</float>`;
    }
    
    // Booleanos
    if (t === "boolean") {
      return `<bool name="${nome}">${v.Valor === true}</bool>`;
    }
    
    // Strings
    if (t === "string") {
      return `<string name="${nome}">${esc(v.Valor)}</string>`;
    }
    
    // Enums
    if (t === "EnumItem") {
      // Tratamento especial para alguns enums que o Roblox espera minúsculo
      let nomeXml = nome;
      if (nome === "Shape") nomeXml = "shape";
      if (nome === "EasingStyle") nomeXml = "EasingStyle";
      return `<token name="${nomeXml}">${num(v.Valor)}</token>`;
    }
    
    // Vector2 / Vector3
    if (t === "Vector2") {
      return `<Vector2 name="${nome}"><X>${num(v.X)}</X><Y>${num(v.Y)}</Y></Vector2>`;
    }
    if (t === "Vector3") {
      // Size em minúsculo no XML do Roblox
      const nomeXml = nome === "Size" ? "size" : nome;
      return `<Vector3 name="${nomeXml}"><X>${num(v.X)}</X><Y>${num(v.Y)}</Y><Z>${num(v.Z)}</Z></Vector3>`;
    }
    
    // Color3
    if (t === "Color3") {
      return `<Color3 name="${nome}"><R>${num(v.R)}</R><G>${num(v.G)}</G><B>${num(v.B)}</B></Color3>`;
    }
    
    // CFrame
    if (t === "CFrame") {
      const comps = v.Componentes || [0,0,0,1,0,0,0,1,0,0,0,1];
      const tags = ["X","Y","Z","R00","R01","R02","R10","R11","R12","R20","R21","R22"];
      return `<CoordinateFrame name="${nome}">${tags.map((tag, i) => `<${tag}>${num(comps[i])}</${tag}>`).join("")}</CoordinateFrame>`;
    }
    
    // UDim
    if (t === "UDim") {
      return `<UDim name="${nome}"><S>${num(v.Scale)}</S><O>${num(v.Offset)}</O></UDim>`;
    }
    
    // UDim2
    if (t === "UDim2") {
      return `<UDim2 name="${nome}"><XS>${num(v.XScale)}</XS><XO>${num(v.XOffset)}</XO><YS>${num(v.YScale)}</YS><YO>${num(v.YOffset)}</YO></UDim2>`;
    }
    
    // NumberRange
    if (t === "NumberRange") {
      return `<NumberRange name="${nome}"><Min>${num(v.Min)}</Min><Max>${num(v.Max)}</Max></NumberRange>`;
    }
    
    // NumberSequence
    if (t === "NumberSequence") {
      const kps = (v.Keypoints || []).map(k => 
        `<Keypoint><Time>${num(k.Time)}</Time><Value>${num(k.Value)}</Value></Keypoint>`
      ).join("");
      return `<NumberSequence name="${nome}">${kps}</NumberSequence>`;
    }
    
    // ColorSequence
    if (t === "ColorSequence") {
      const kps = (v.Keypoints || []).map(k => 
        `<Keypoint><Time>${num(k.Time)}</Time><Color><R>${num(k.R)}</R><G>${num(k.G)}</G><B>${num(k.B)}</B></Color></Keypoint>`
      ).join("");
      return `<ColorSequence name="${nome}">${kps}</ColorSequence>`;
    }
    
    // Font
    if (t === "Font") {
      return `<Font name="${nome}"><Family>${esc(v.Family)}</Family><Weight>${num(v.Weight)}</Weight><Style>${num(v.Style)}</Style></Font>`;
    }
    
    // Instance (refs)
    if (t === "Instance") {
      return ""; // skip
    }
    
    return "";
  };

  // ============================================================
  // SERIALIZAR OBJETO (universal)
  // ============================================================
  const serializar = (obj) => {
    if (!obj || typeof obj !== "object") return "";
    const classe = obj.Classe || obj.ClassName;
    if (!classe) return "";
    
    // Ignora classes de runtime
    const IGNORAR = {
      Terrain: 1, Camera: 1, Player: 1, PlayerGui: 1, Backpack: 1,
      PlayerScripts: 1, TouchTransmitter: 1, UnionOperation: 1,
      NegateOperation: 1, IntersectOperation: 1, PartOperation: 1,
      SurfaceAppearance: 1, EditableImage: 1, EditableMesh: 1,
      WrapLayer: 1, WrapTarget: 1
    };
    if (IGNORAR[classe]) return "";
    
    let p = `<string name="Name">${esc(obj.Nome || obj.Name || classe)}</string>`;
    
    // Aplica TODAS as propriedades
    if (obj.Props) {
      for (const [nome, valor] of Object.entries(obj.Props)) {
        p += formatValue(nome, valor);
      }
    }

    const filhosXml = (obj.Filhos || obj.Children || []).map(serializar).filter(Boolean).join("");
    return item(classe, p, filhosXml);
  };

  // ============================================================
  // DISTRIBUIR SERVIÇOS
  // ============================================================
  const SERVICOS = [
    "Workspace", "Lighting", "ReplicatedFirst", "ReplicatedStorage",
    "ServerScriptService", "ServerStorage", "StarterGui", "StarterPack",
    "StarterPlayer", "SoundService", "Teams"
  ];

  const blocos = {};
  for (const servico of SERVICOS) {
    const secao = mapData[servico];
    if (secao && secao.Filhos) {
      // Serializa o serviço com TODAS as propriedades + filhos
      blocos[servico] = secao.Filhos.map(serializar).filter(Boolean).join("");
    } else if (secao && secao.Props) {
      blocos[servico] = "";
    } else {
      blocos[servico] = "";
    }
  }

  // Se Workspace vazio, adiciona Baseplate
  if (!blocos.Workspace) {
    blocos.Workspace = serializar({
      Classe: "Part",
      Nome: "Baseplate",
      Props: {
        Anchored: { Tipo: "boolean", Valor: true },
        Size: { Tipo: "Vector3", X: 512, Y: 20, Z: 512 },
        CFrame: { Tipo: "CFrame", Componentes: [0, -10, 0, 1,0,0,0,1,0,0,0,1] },
        Material: { Tipo: "EnumItem", Valor: 816 },
        Color: { Tipo: "Color3", R: 0.39, G: 0.39, B: 0.39 }
      }
    });
  }

  // ============================================================
  // PROPRIEDADES DOS SERVIÇOS (Lighting global, etc.)
  // ============================================================
  const propsServicos = {};
  for (const servico of SERVICOS) {
    const secao = mapData[servico];
    if (secao && secao.Props) {
      let propsXml = "";
      for (const [nome, valor] of Object.entries(secao.Props)) {
        propsXml += formatValue(nome, valor);
      }
      if (propsXml) propsServicos[servico] = propsXml;
    }
  }

  // ============================================================
  // XML FINAL
  // ============================================================
  const xml = `<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">
<Meta name="ExplicitAutoJoints">true</Meta>
<External>null</External>
<External>nil</External>
${SERVICOS.map(s => {
  const props = `<string name="Name">${s}</string>` + (propsServicos[s] || "");
  return item(s, props, blocos[s] || "");
}).join("\n")}
</roblox>`;

  return { xml, total: refId };
}
