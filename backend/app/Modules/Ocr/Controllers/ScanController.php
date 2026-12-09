<?php

namespace App\Modules\Ocr\Controllers;

use App\Modules\Ocr\Services\ParseClient;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;

class ScanController extends Controller
{
    /**
     * Reads one bill. Nothing is saved here.
     *  - image_base64 (+ image_mime): the bill photo, resized by the browser. A vision model looks at it. Normal way.
     *  - ocr_text: text read by Tesseract in the browser. Backup way.
     */
    public function parse(Request $request, ParseClient $client): JsonResponse
    {
        $data = $request->validate([
            'image_base64' => ['required_without:ocr_text', 'nullable', 'string', 'max:12000000'], // ~9 MB of picture
            'image_mime' => ['nullable', 'in:image/jpeg,image/png,image/webp'],
            'ocr_text' => ['required_without:image_base64', 'nullable', 'string', 'max:200000'],
        ]);

        if (! empty($data['image_base64'])) {
            return response()->json($client->parseImage($data['image_base64'], $data['image_mime'] ?? 'image/jpeg'));
        }

        return response()->json($client->parse($data['ocr_text']));
    }
}