module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    return res.status(500).json({ error: '尚未設定 API 金鑰' });
  }

  const b = req.body;
  if (!b || typeof b !== 'object' || JSON.stringify(b).length > 4000) {
    return res.status(400).json({ error: '輸入資料有誤' });
  }

  const base = 'https://generativelanguage.googleapis.com/v1beta';
  const headers = {
    'Content-Type': 'application/json',
    'x-goog-api-key': key
  };

  try {
    const list = await fetch(`${base}/models?pageSize=100`, { headers });
    const data = await list.json();

    if (!list.ok) {
      return res.status(list.status).json({
        error: `模型查詢失敗：${data.error?.status || list.status}`
      });
    }

    const models = (data.models || []).filter(m =>
      m.supportedGenerationMethods?.includes('generateContent') &&
      /gemini.*flash/i.test(m.name) &&
      !/image|audio|tts|live|robotics|preview|experimental/i.test(m.name)
    );

    const model = models.find(m => m.name === 'models/gemini-3.5-flash') || models[0];

    if (!model) {
      return res.status(404).json({ error: '找不到可用的 Flash 文字模型' });
    }

    const prompt = `你是 RoomFit 家具選購顧問。
請使用繁體中文，根據以下使用者需求推薦家具。
需求：${JSON.stringify(b)}

請提供：
1. 適合的家具類型
2. 建議尺寸與材質
3. 預估價格範圍
4. 推薦理由
5. 環境限制與選購注意事項
不得超過使用者指定的尺寸及預算。
若無法符合條件，請明確說明。
請使用 Google 搜尋台灣實際販售的家具，推薦最多三項符合需求的商品，提供商品名稱、價格、尺寸、推薦理由及商品頁面連結。若無法確認資訊，請明確標示，不得捏造。`;

    const r = await fetch(`${base}/${model.name}:generateContent`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
tools: [{ google_search: {} }],
generationConfig: { maxOutputTokens: 4096 }
      })
    });

    const j = await r.json();

    if (!r.ok) {
      return res.status(r.status).json({
        error: `Gemini 回傳 ${r.status}：${j.error?.message || '未知錯誤'}`
      });
    }

    const answer = j.candidates?.[0]?.content?.parts
      ?.map(p => p.text || '').join('');

    return res.status(200).json({
      answer: answer || '暫時沒有分析結果，請再試一次。'
    });

  } catch (e) {
    return res.status(502).json({
      error: '連線失敗，請稍後重試'
    });
  }
};
