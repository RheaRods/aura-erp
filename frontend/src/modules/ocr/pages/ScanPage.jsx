import { Upload, FileText, AlertTriangle, Loader2, Scan } from "lucide-react";
import { Button, Card } from "@/modules/procurement/components/ui";
import { PageHead } from "@/modules/procurement/components/board";

/** STEP 1: upload a photo of the supplier bill. AURA reads it, then the manager checks what it read. */
export default function ScanPage({ file, previewUrl, scanning, scanStage, scanError, scanDuplicate, onFileChange, onScan, onHistory }) {
    return (<>
      <PageHead title="Scan a bill" subtitle="Upload a clear photo of the supplier bill. AURA reads it, then you check what it read."/>

      <Card>
        <div className="p-5 pt-2">
          <label className="mb-4 block cursor-pointer rounded-[26px] border-2 border-dashed border-ink-200 bg-ink-50 p-8 text-center transition-colors hover:border-iris-300 hover:bg-white">
            <input type="file" accept=".png,.jpg,.jpeg,.webp" onChange={onFileChange} className="sr-only"/>
            {previewUrl ? (
              <img src={previewUrl} alt="The bill you uploaded" className="mx-auto max-h-80 rounded-2xl"/>
            ) : file ? (
              <span className="flex flex-col items-center gap-3 text-ink-700">
                <FileText className="h-10 w-10"/>
                <span className="font-semibold">{file.name}</span>
              </span>
            ) : (
              <span className="flex flex-col items-center gap-2 text-ink-500">
                <Upload className="h-10 w-10 text-iris-500"/>
                <span className="text-lg font-bold text-ink-900">Drop a photo here, or click to choose</span>
                <span className="text-sm">PNG, JPG or WEBP, up to 8 MB</span>
              </span>
            )}
          </label>

          {scanDuplicate && (
            <div className="mb-4 rounded-[20px] bg-amber-50 p-4 text-[15px] text-amber-700">
              <p className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0"/>
                <span><strong>This bill is already in AURA.</strong>{" "}
                  Bill {scanDuplicate.bill_number} from {scanDuplicate.supplier} was saved
                  {scanDuplicate.uploaded_at ? ` on ${new Date(scanDuplicate.uploaded_at).toLocaleDateString("en-IN")}` : " earlier"},
                  so it was not added again. If this is a different bill, check the bill number.</span>
              </p>
              <div className="mt-3"><Button variant="primary" onClick={onHistory}>Go to Invoices</Button></div>
            </div>)}

          {scanError && (
            <p className="mb-4 flex items-start gap-2 rounded-[20px] bg-rose-50 p-4 text-[15px] text-rose-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0"/> {scanError}
            </p>)}

          <Button variant="primary" className="px-5 py-3" disabled={!file || scanning} onClick={onScan}>
            {scanning
              ? <><Loader2 className="h-4 w-4 animate-spin"/> {scanStage || "Reading the bill..."}</>
              : <><Scan className="h-4 w-4"/> Read this bill</>}
          </Button>
        </div>
      </Card>
    </>);
}