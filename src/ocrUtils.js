// Hàm chuyển đổi File sang Base64
const fileToBase64 = (file) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = error => reject(error);
  });
};

export const extractTextFromImagesBatch = async (imageFiles, apiKey, selectedModel, onProgress) => {
  if (!apiKey) {
    throw new Error("Vui lòng nhập API Key của Google Gemini.");
  }
  
  onProgress(0.1); 
  
  try {
    // Tối ưu hóa: Chuyển đổi tất cả hình ảnh sang base64 song song (Concurrency)
    const base64Images = await Promise.all(imageFiles.map(file => fileToBase64(file)));
    
    const imageParts = base64Images.map((base64Image, index) => ({
      inline_data: {
        mime_type: imageFiles[index].type,
        data: base64Image
      }
    }));

    onProgress(0.3);

    const prompt = `
Bạn là một chuyên gia phân tích dữ liệu y tế. Tôi đang cung cấp cho bạn ${imageFiles.length} hình ảnh chứa các phiếu kết quả Hô hấp ký (Spirometry).
Nhiệm vụ của bạn là trích xuất thông số từ TẤT CẢ các hình ảnh này và trả về kết quả dưới dạng MỘT MẢNG JSON (JSON Array) duy nhất chứa ${imageFiles.length} object.
Thứ tự các object trong mảng phải tương ứng chính xác với thứ tự các hình ảnh được cung cấp.

Cấu trúc MỖI object trong mảng JSON phải đúng như sau:
{
  "id": "mã ID (số)",
  "name": "họ và tên",
  "birthDate": "chỉ lấy năm sinh (ví dụ 1986)",
  "height": "chiều cao",
  "weight": "cân nặng",
  "vcPred": "giá trị cột Predicted của dòng *VC (hoặc VC)",
  "vcPre1": "giá trị cột PRE #1 của dòng *VC (hoặc VC)",
  "fvcPred": "giá trị cột Predicted của dòng *FVC (hoặc FVC)",
  "fvcPre1": "giá trị cột PRE #1 của dòng *FVC (hoặc FVC)",
  "fev1Pred": "giá trị cột Predicted của dòng *FEV1 (hoặc FEV1)",
  "fev1Pre1": "giá trị cột PRE #1 của dòng *FEV1 (hoặc FEV1)"
}

Lưu ý quan trọng: 
- Bạn KHÔNG được nhầm lẫn các thông số *VC, *FVC với các tỷ lệ như FEV1/FVC hay FEV1/VC.
- Nếu không tìm thấy thông số nào, hãy để chuỗi rỗng "".
- KẾT QUẢ TRẢ VỀ PHẢI BẮT ĐẦU BẰNG DẤU NGOẶC VUÔNG '[' VÀ KẾT THÚC BẰNG DẤU NGOẶC VUÔNG ']'. Không in thêm văn bản dư thừa nào khác.
`;

    const modelName = selectedModel || 'gemini-1.5-flash-latest';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`;

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              ...imageParts
            ]
          }
        ]
      })
    });

    onProgress(0.8);

    const data = await response.json();

    if (!response.ok || data.error) {
      throw new Error(data.error?.message || `HTTP Error ${response.status}`);
    }

    const textResponse = data.candidates[0].content.parts[0].text;
    
    // Tối ưu hóa: Trích xuất chính xác khối JSON bằng Regex để tránh lỗi khi AI nói thêm chữ
    let jsonString = textResponse;
    const jsonMatch = textResponse.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      jsonString = jsonMatch[0];
    } else {
      // Dự phòng nếu không tìm thấy mảng, thử tìm object
      const objMatch = textResponse.match(/\{[\s\S]*\}/);
      if (objMatch) {
        jsonString = `[${objMatch[0]}]`;
      }
    }
    
    const result = JSON.parse(jsonString);
    onProgress(1.0); 
    
    // Nếu kết quả không phải mảng, hoặc số lượng phần tử không khớp, cố gắng điều chỉnh
    let finalResult = Array.isArray(result) ? result : [result];
    
    return finalResult;

  } catch (error) {
    console.error("Gemini API Error:", error);
    throw error;
  }
};
