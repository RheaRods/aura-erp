<?php

namespace App\Modules\Ocr\Services;

use App\Modules\Ocr\Exceptions\OcrException;
use Illuminate\Support\Facades\Http;

/**
 * Sends the bill to the parse-invoice Edge Function, which asks Groq to turn it into rows.
 *  - parseImage(): the PHOTO goes to a vision model that looks at the bill itself (best quality, the normal way).
 *  - parse(): only text read in the browser by Tesseract (backup when the picture could not be read).
 * The browser never sees the function URL or the key.
 */
class ParseClient
{
    /** Backup path: text read from the image by Tesseract in the browser. */
    public function parse(string $ocrText): array
    {
        return $this->send(['ocr_text' => $ocrText]);
    }

    /** Normal path: the (already resized) bill photo as base64. */
    public function parseImage(string $imageBase64, string $mime = 'image/jpeg'): array
    {
        return $this->send(['image_base64' => $imageBase64, 'image_mime' => $mime]);
    }

    private function send(array $payload): array
    {
        $url = config('ocr.parse_url');
        if (! $url) {
            throw new OcrException('OCR_PARSE_URL is not set in the backend .env.', 500);
        }

        $response = Http::timeout(75)
            ->acceptJson()
            ->withToken((string) config('ocr.parse_key'))
            ->post($url, $payload);

        $data = $response->json();
        if ($response->failed() || (is_array($data) && ! empty($data['error']))) {
            $reason = is_array($data) && ! empty($data['error']) ? $data['error'] : 'The reader returned status '.$response->status().'.';
            $stage = is_array($data) && ! empty($data['debug_stage']) ? " ({$data['debug_stage']})" : '';
            throw new OcrException($reason.$stage, 502);
        }
        if (! is_array($data)) {
            throw new OcrException('The reader sent an answer that could not be understood.', 502);
        }

        return $data;
    }
}