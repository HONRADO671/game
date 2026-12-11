export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(200).json({
      status: "online",
      info: "Envie um POST com JSON para publicar o mapa",
    });
  }

  try {
    const modoTeste = req.query.teste === "1";
    const dados = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    const nome = dados.Nome || "sem-nome";

    const gerarId = (c) => {
      c.valor++;
      return `RBX${c.valor.toString(16).toUpperCase().padStart(32, "0")}`;
    };

    const packColor3 = (r, g, b) => {
      const ri = Math.round(Math.max(0, Math.min(1, r ?? 1)) * 255);
      const gi = Math.round(Math.max(0, Math.min(1, g ?? 1)) * 255);
      const bi = Math.round(Math.max(0, Math.min(1, b ?? 1)) * 255);
      return ((255 << 24) | (ri << 16) | (gi << 8) | bi) >>> 0;
    };

    const getMaterialId = (n) => {
      const m = {
        Plastic: 256, SmoothPlastic: 272, Neon: 288, Wood: 512, Slate: 800,
        Concrete: 816, Metal: 1040, Glass: 1568,
      };
      return m[n] || 256;
    };

    const escaparXML = (s) =>
      String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

    const gerarXMLItem = (obj, c) => {
      const classe = obj.Classe || "Folder";
      const id = gerarId(c);
      let props = `<string name="Name">${escaparXML(obj.Nome || "Item")}</string>`;

      if (classe === "Part" || classe === "WedgePart") {
        if (obj.Position && obj.Size) {
          const [px, py, pz] = obj.Position;
          const [sx, sy, sz] = obj.Size;
          const [r, g, b] = obj.Color || [0.64, 0.64, 0.64];

          props += `\n<bool name="Anchored">${obj.Anchored !== false}</bool>`;
          props += `\n<bool name="CanCollide">true</bool>`;
          props += `\n<CoordinateFrame name="CFrame">`;
          props += `\n  <X>${px}</X><Y>${py}</Y><Z>${pz}</Z>`;
          props += `\n  <R00>1</R00><R01>0</R01><R02>0</R02>`;
          props += `\n  <R10>0</R10><R11>1</R11><R12>0</R12>`;
          props += `\n  <R20>0</R20><R21>0</R21><R22>1</R22>`;
          props += `\n</CoordinateFrame>`;
          props += `\n<Color3uint8 name="Color3uint8">${packColor3(r, g, b)}</Color3uint8>`;
          props += `\n<token name="Material">${getMaterialId(obj.Material || "Plastic")}</token>`;
          props += `\n<float name="Reflectance">0</float>`;
          props += `\n<float name="Transparency">0</float>`;
          props += `\n<Vector3 name="size"><X>${sx}</X><Y>${sy}</Y><Z>${sz}</Z></Vector3>`;

          if (classe === "Part") {
            let shapeToken = 1;
            if (obj.Shape && obj.Shape.includes("Ball")) shapeToken = 0;
            if (obj.Shape && obj.Shape.includes("Cylinder")) shapeToken = 2;
            props += `\n<token name="shape">${shapeToken}</token>`;
          }
        }
      }

      if (classe === "Script" || classe === "LocalScript" || classe === "ModuleScript") {
        const fonte = String(obj.Source || "").replace(/\]\]>/g, "]]]]><![CDATA[>");
        props += `\n<ProtectedString name="Source"><![CDATA[${fonte}]]></ProtectedString>`;
        if (classe !== "ModuleScript") props += `\n<bool name="Disabled">false</bool>`;
      }

      let filhosXML = "";
      if (obj.Filhos) {
        for (const filho of obj.Filhos) filhosXML += gerarXMLItem(filho, c);
      }

      return `
  <Item class="${classe}" referent="${id}">
    <Properties>
      ${props}
    </Properties>
    ${filhosXML}
  </Item>`;
    };

    const contador = { valor: 1 };
    let xmlWorkspace = "";
    const mapa = dados.Servicos || dados;

    if (mapa.Workspace && mapa.Workspace.Filhos) {
      for (const obj of mapa.Workspace.Filhos) {
        xmlWorkspace += gerarXMLItem(obj, contador);
      }
    }

    const rbxlxCompleto = `<?xml version="1.0" encoding="utf-8"?>
<roblox version="4">
  <Item class="Workspace" referent="RBXWORKSPACE">
    <Properties>
      <string name="Name">Workspace</string>
    </Properties>
    ${xmlWorkspace}
  </Item>
</roblox>`;

    const rbxlxMinimo = `<?xml version="1.0" encoding="utf-8"?>
<roblox version="4">
  <Item class="Workspace" referent="RBX0">
    <Properties>
      <string name="Name">Workspace</string>
    </Properties>
  </Item>
</roblox>`;

    const rbxlx = modoTeste ? rbxlxMinimo : rbxlxCompleto;
    const apiKey = dados.ApiKey;

    if (dados.UniverseId && dados.PlaceId && apiKey) {
      const resp = await fetch(
        `https://apis.roblox.com/universes/v1/${dados.UniverseId}/places/${dados.PlaceId}/versions?versionType=Published`,
        {
          method: "POST",
          headers: { "x-api-key": apiKey, "Content-Type": "application/xml" },
          body: rbxlx,
        }
      );
      const texto = await resp.text();

      if (resp.ok) {
        return res.status(200).json({ status: "publicado", nome, teste: modoTeste });
      }
      return res.status(400).json({
        status: "erro_publicar",
        erro: texto,
        httpRoblox: resp.status,
        teste: modoTeste,
        tamanhoXML: rbxlx.length,
      });
    }

    return res.status(200).json({ status: "salvo", nome });
  } catch (erro) {
    return res.status(500).json({ status: "erro_500", detalhes: String(erro) });
  }
    }
