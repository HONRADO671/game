function montarXml(mapData) {
  let refId = 0;
  const erros = [];
  const ignorados = {};
  const naoConvertidas = {};

  const item = (classe, props, filhos = "") =>
    `<Item class="${classe}" referent="RBX${refId++}"><Properties>${props}</Properties>${filhos}</Item>`;

  const lerProps = (o) => {
    const p = o?.Props || o?.Propriedades || o?.props || o?.properties;
    if (p && typeof p === "object") return p;
    const fora = ["ClassName","className","Classe","classe","Name","name","Nome","nome","Children","children","Filhos"];
    const res = {};
    for (const [k, v] of Object.entries(o || {})) if (!fora.includes(k)) res[k] = v;
    return res;
  };

  const serializar = (obj) => {
    try {
      if (!obj || typeof obj !== "object" || Array.isArray(obj)) return "";
      const classe = String(obj.ClassName || obj.className || obj.Classe || obj.classe || "");
      if (!/^[A-Za-z][A-Za-z0-9]*$/.test(classe)) return "";
      if (IGNORAR.has(classe)) { ignorados[classe] = (ignorados[classe] || 0) + 1; return ""; }

      let p = `<string name="Name">${esc(obj.Name || obj.name || obj.Nome || obj.nome || classe)}</string>`;

      for (const [nome, valor] of Object.entries(lerProps(obj))) {
        const x = formatValue(nome, valor);
        if (x) p += x;
        else naoConvertidas[`${classe}.${nome}`] = true;
      }

      const filhos = [obj.Children, obj.Filhos, obj.children].find(Array.isArray) || [];
      return item(classe, p, filhos.map(serializar).filter(Boolean).join(""));
    } catch (e) {
      erros.push(`${obj?.ClassName || "?"}: ${e.message}`);
      return "";
    }
  };

  // Aceita QUALQUER formato: { Workspace: { Filhos } }, { Workspace: [...] }, { Workspace: { Classe, Filhos } }, etc.
  const SERVICOS_LISTA = [
    "Workspace", "Lighting", "ReplicatedFirst", "ReplicatedStorage", "ServerScriptService",
    "ServerStorage", "StarterGui", "StarterPack", "StarterPlayer", "SoundService", "Teams"
  ];
  const blocos = {};
  const contagem = {};

  for (const s of SERVICOS_LISTA) {
    const no = mapData?.[s] || mapData?.[s.toLowerCase()];
    let filhos = [];
    if (Array.isArray(no)) filhos = no;
    else if (no && typeof no === "object") {
      filhos = [no.Children, no.Filhos, no.children].find(Array.isArray) || [];
    }
    blocos[s] = filhos.map(serializar).filter(Boolean).join("");
    contagem[s] = filhos.length;
  }

  const total = Object.values(contagem).reduce((a, b) => a + b, 0);

  // Só cai no fallback se o Workspace realmente vier vazio
  if (!contagem.Workspace) {
    blocos.Workspace = serializar({
      ClassName: "Part", Name: "Baseplate",
      Props: {
        Anchored: { Tipo: "boolean", Valor: true },
        Size: { Tipo: "Vector3", X: 512, Y: 20, Z: 512 },
        CFrame: { Tipo: "CFrame", Componentes: [0,-10,0,1,0,0,0,1,0,0,0,1] },
        Material: { Tipo: "EnumItem", Valor: 816 },
        Color: { Tipo: "Color3", R: 0.39, G: 0.39, B: 0.39 }
      }
    });
    blocos.Workspace += serializar({
      ClassName: "SpawnLocation", Name: "SpawnLocation",
      Props: {
        Anchored: { Tipo: "boolean", Valor: true },
        Size: { Tipo: "Vector3", X: 12, Y: 1, Z: 12 },
        CFrame: { Tipo: "CFrame", Componentes: [0,5,0,1,0,0,0,1,0,0,0,1] },
        Material: { Tipo: "EnumItem", Valor: 816 },
        Color: { Tipo: "Color3", R: 0.64, G: 0.64, B: 0.64 }
      }
    });
    contagem.Workspace = 2;
  }

  const xml = `<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">
<Meta name="ExplicitAutoJoints">true</Meta>
<External>null</External>
<External>nil</External>
${SERVICOS_LISTA.map(s => item(s, `<string name="Name">${s}</string>`, blocos[s] || "")).join("\n")}
</roblox>`;

  return { xml, contagem, ignorados, total, erros, naoConvertidas: Object.keys(naoConvertidas) };
}
