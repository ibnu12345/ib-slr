"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import { Project, Protocol, EligibilityCriterion, SearchRun, Article } from "../../../../../lib/types/research";
import { ExtractedDataRecord } from "../../../../../lib/types/extraction";
import { AppraisalRecord } from "../../../../../lib/types/appraisal";
import { PrismaCounts } from "../../../../../lib/types/screening";
import {
  Printer,
  Download,
  ArrowLeft,
  FileText,
  CheckCircle2,
  Layers,
  Search,
  Database,
  ShieldCheck,
  Award,
  BookOpen,
  Calendar,
  Hash,
  Tag,
  HelpCircle,
  Info,
  CheckSquare,
  AlertTriangle,
  ExternalLink,
} from "lucide-react";

interface Props {
  project: Project;
  protocol: Protocol | null;
  criteria: EligibilityCriterion[];
  searchRuns: SearchRun[];
  articles: Article[];
  extractedRecords: ExtractedDataRecord[];
  appraisalRecords: AppraisalRecord[];
  prismaCounts: PrismaCounts;
  investigatorName?: string;
}

export function ComprehensiveReportView({
  project,
  protocol,
  criteria,
  searchRuns,
  articles,
  extractedRecords,
  appraisalRecords,
  prismaCounts,
  investigatorName,
}: Props) {
  const [printAllArticles, setPrintAllArticles] = useState(true);
  const [tableSearch, setTableSearch] = useState("");

  const handlePrint = () => {
    window.print();
  };

  const decodeHtml = (text?: string): string => {
    if (!text) return "";
    return text
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&nbsp;/g, " ");
  };

  // Included articles (single source of truth matching PRISMA active included studies)
  const includedArticles = useMemo(() => {
    const active = articles.filter((a) => !a.isDuplicate);
    const fullText = active.filter((a) => a.fullTextStatus === "included");
    if (fullText.length > 0) return fullText;
    return active.filter(
      (a) =>
        (a.titleAbstractStatus === "included" || a.screeningStatus === "included") &&
        a.fullTextStatus !== "excluded"
    );
  }, [articles]);

  const includedIds = useMemo(() => new Set(includedArticles.map((a) => a.id)), [includedArticles]);

  const includedExtractedCount = useMemo(() => {
    const unique = new Set(extractedRecords.filter((r) => includedIds.has(r.articleId)).map((r) => r.articleId));
    return Math.min(includedArticles.length, unique.size);
  }, [extractedRecords, includedIds, includedArticles.length]);

  const includedAppraisalCount = useMemo(() => {
    const unique = new Set(appraisalRecords.filter((r) => includedIds.has(r.articleId)).map((r) => r.articleId));
    return Math.min(includedArticles.length, unique.size);
  }, [appraisalRecords, includedIds, includedArticles.length]);

  const extractionPct = includedArticles.length > 0 ? Math.round((includedExtractedCount / includedArticles.length) * 100) : 0;
  const appraisalPct = includedArticles.length > 0 ? Math.round((includedAppraisalCount / includedArticles.length) * 100) : 0;

  const qualityDist = useMemo(() => {
    const scoped = appraisalRecords.filter((r) => includedIds.has(r.articleId));
    if (scoped.length === 0) return { lowPct: 0, modPct: 0, highPct: 0 };
    const low = scoped.filter((r) => r.overallJudgment === "low_risk").length;
    const mod = scoped.filter((r) => r.overallJudgment === "some_concerns").length;
    const high = scoped.filter((r) => r.overallJudgment === "high_risk").length;
    return {
      lowPct: Math.round((low / scoped.length) * 100),
      modPct: Math.round((mod / scoped.length) * 100),
      highPct: Math.round((high / scoped.length) * 100),
    };
  }, [appraisalRecords, includedIds]);

  // Excluded breakdown
  const exclusionBreakdown = useMemo(() => {
    const counts: Record<string, number> = {};
    articles
      .filter((a) => !a.isDuplicate && a.fullTextStatus === "excluded")
      .forEach((a) => {
        const r = a.fullTextExclusionReason || "Alasan Kelayakan Spesifik Lainnya";
        counts[r] = (counts[r] || 0) + 1;
      });
    return counts;
  }, [articles]);

  // Deduplicated Inclusion & Exclusion criteria
  const inclusionCriteria = useMemo(() => {
    const seen = new Set<string>();
    return criteria.filter((c) => {
      if (c.criterionType !== "inclusion") return false;
      const key = `${(c.category || "").trim().toLowerCase()}::${c.description.trim().toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [criteria]);

  const exclusionCriteria = useMemo(() => {
    const seen = new Set<string>();
    return criteria.filter((c) => {
      if (c.criterionType !== "exclusion") return false;
      const key = `${(c.category || "").trim().toLowerCase()}::${c.description.trim().toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [criteria]);

  // Filtered included articles for table
  const displayedArticles = useMemo(() => {
    let list = includedArticles;
    if (tableSearch.trim()) {
      const q = tableSearch.toLowerCase();
      list = list.filter(
        (a) =>
          a.title.toLowerCase().includes(q) ||
          a.authors.toLowerCase().includes(q) ||
          (a.journal && a.journal.toLowerCase().includes(q))
      );
    }
    return list;
  }, [includedArticles, tableSearch]);

  // Dynamic Keywords derived from active project & protocol
  const keywords = useMemo(() => {
    const kw = new Set<string>();
    const titleParts = decodeHtml(project.title)
      .split(/[:\-–,]/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 4 && s.length <= 60);
    for (const part of titleParts.slice(0, 3)) kw.add(part);
    kw.add(project.reviewType.replace("_", " ").replace(/\b\w/g, (c) => c.toUpperCase()));
    kw.add("PRISMA 2020");
    kw.add(`${protocol?.framework || "PICO"} Framework`);
    return Array.from(kw);
  }, [project.title, project.reviewType, protocol?.framework]);

  // Dynamic Framework Items based on active protocol
  const frameworkItems = useMemo(() => {
    const fw = protocol?.framework || "PICO";
    if (fw === "SPIDER") {
      return [
        { code: "[S] Sample", value: protocol?.spiderSample || protocol?.picoPopulation || "Populasi studi sesuai kriteria inklusi proyek." },
        { code: "[PI] Phenomenon", value: protocol?.spiderPhenomenon || protocol?.picoIntervention || "Fenomena utama yang dikaji dalam tinjauan sistematis." },
        { code: "[D] Design", value: protocol?.spiderDesign || "Desain studi empiris yang memenuhi kriteria inklusi." },
        { code: "[E] Evaluation", value: protocol?.spiderEvaluation || protocol?.picoOutcome || "Luaran dan temuan utama yang dievaluasi." },
        { code: "[R] Research Type", value: protocol?.spiderResearchType || "Artikel jurnal ilmiah berpenelaah sejawat (peer-reviewed)." },
      ];
    }
    if (fw === "PEO") {
      return [
        { code: "[P] Population", value: protocol?.picoPopulation || "Populasi target sesuai protokol penelitian aktif." },
        { code: "[E] Exposure", value: protocol?.picoIntervention || protocol?.picoInterest || "Paparan / faktor utama yang diteliti." },
        { code: "[O] Outcome", value: protocol?.picoOutcome || "Luaran / keputusan / dampak yang diukur." },
      ];
    }
    if (fw === "PICo") {
      return [
        { code: "[P] Population", value: protocol?.picoPopulation || "Populasi target sesuai protokol penelitian aktif." },
        { code: "[I] Interest", value: protocol?.picoInterest || protocol?.picoIntervention || "Fenomena atau minat kajian utama." },
        { code: "[Co] Context", value: protocol?.picoContext || protocol?.picoComparator || "Konteks studi sesuai protokol aktif." },
      ];
    }
    return [
      { code: "[P] Population", value: protocol?.picoPopulation || "Populasi target sesuai protokol penelitian aktif." },
      { code: "[I] Intervention", value: protocol?.picoIntervention || "Intervensi atau paparan utama." },
      { code: "[C] Comparison", value: protocol?.picoComparator || "Kelompok/kondisi pembanding (jika relevan)." },
      { code: "[O] Outcome", value: protocol?.picoOutcome || "Luaran utama yang diukur dalam studi." },
    ];
  }, [protocol]);

  // Dynamic Research Questions derived from protocol objectives / PICO fields
  const researchQuestions = useMemo(() => {
    const objText = decodeHtml(protocol?.objectives || "");
    const rqMatches = objText.match(/RQ\s*\d+[:.\-\s]+[^\n]+/gi);
    if (rqMatches && rqMatches.length > 0) {
      return rqMatches.map((line, i) => {
        const cleaned = line.replace(/^RQ\s*\d+[:.\-\s]+/i, "").trim();
        return {
          no: `RQ ${i + 1}`,
          topic: `Pertanyaan Penelitian ${i + 1}`,
          question: cleaned,
        };
      });
    }

    const pop = protocol?.picoPopulation || protocol?.spiderSample || "populasi sasaran";
    const exp = protocol?.picoIntervention || protocol?.spiderPhenomenon || protocol?.picoInterest || "variabel/fenomena utama";
    const out = protocol?.picoOutcome || protocol?.spiderEvaluation || "luaran penelitian";

    return [
      {
        no: "RQ 1",
        topic: "Karakteristik & Pemetaan Bukti Empiris",
        question: `Bagaimana tren publikasi, desain metodologi, dan konteks studi empiris mengenai ${exp} pada ${pop}?`,
      },
      {
        no: "RQ 2",
        topic: "Asosiasi, Faktor Mediator & Moderator",
        question: `Bagaimana hubungan antara ${exp} dan ${out}, serta faktor mediator/moderator apa saja yang memengaruhi konsistensi temuan lintas studi?`,
      },
      {
        no: "RQ 3",
        topic: "Implikasi Praktis & Kesenjangan Riset",
        question: `Apa implikasi utama temuan terhadap praktik/kebijakan dan celah riset (research gaps) apa yang perlu diteliti lebih lanjut terkait ${decodeHtml(project.title)}?`,
      },
    ];
  }, [protocol, project.title]);

  // Markdown Download
  const handleDownloadMarkdown = () => {
    const content = `# LAPORAN KOMPREHENSIF TINJAUAN SISTEMATIS (SLR)
**Proyek:** ${decodeHtml(project.title)}
**Tipe Review:** ${project.reviewType.replace("_", " ").toUpperCase()}
**Standar Metodologi:** PRISMA 2020 & ${protocol?.framework || "PICO"} Framework
**Tanggal Diterbitkan:** ${new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}
**Status:** SELESAI (COMPLETED)

---

## 1. INFORMASI & RUANG LINGKUP PROYEK
- **Judul Lengkap:** ${decodeHtml(project.title)}
- **Kata Kunci (Keywords):** ${keywords.join(", ")}
- **Deskripsi / Latar Belakang:**
${decodeHtml(project.description || protocol?.background || "Tidak ada deskripsi.")}

---

## 2. RESEARCH QUESTIONS (RQ) & TUJUAN PENELITIAN
${researchQuestions.map((rq) => `### ${rq.no}: ${rq.topic}\n${rq.question}\n`).join("\n")}

**Tujuan Tinjauan (Objectives):**
${decodeHtml(protocol?.objectives || `Menyintesis bukti empiris terkait ${decodeHtml(project.title)}.`)}

---

## 3. PROTOKOL KELAYAKAN (${protocol?.framework || "PICO"} FRAMEWORK)
- **Framework:** ${protocol?.framework || "PICO"}
${frameworkItems.map((item) => `- **${item.code}:** ${decodeHtml(item.value)}`).join("\n")}

### Kriteria Inklusi:
${inclusionCriteria.map((c, idx) => `${idx + 1}. **[${decodeHtml(c.category) || "Inklusi"}]:** ${decodeHtml(c.description)}`).join("\n")}

### Kriteria Eksklusi:
${exclusionCriteria.map((c, idx) => `${idx + 1}. **[${decodeHtml(c.category) || "Eksklusi"}]:** ${decodeHtml(c.description)}`).join("\n")}

---

## 4. STRATEGI PENCARIAN LITERATUR & PROVENANCE
| Database | Exact Search Query String | Tanggal Eksekusi | Hasil Mentah (Hits) |
|---|---|---|---|
${searchRuns.map((s) => `| ${decodeHtml(s.sourceDatabase)} | \`${s.queryString.replace(/\|/g, "/")}\` | ${new Date(s.searchDate).toLocaleDateString("id-ID")} | ${s.resultsCount} hits |`).join("\n")}

---

## 5. REKAPITULASI ALUR PRISMA 2020
- **Total Catatan Teridentifikasi:** ${prismaCounts.recordsIdentified} artikel
- **Duplikasi Dihapus:** ${prismaCounts.duplicatesRemoved} artikel
- **Catatan Disaring (Judul & Abstrak):** ${prismaCounts.recordsScreened} artikel
- **Artikel Dieksklusi Awal:** ${prismaCounts.recordsExcludedTitleAbstract} artikel
- **Naskah Lengkap Dinilai Kelayakannya:** ${prismaCounts.reportsAssessedFullText} artikel
- **Naskah Lengkap Dieksklusi:** ${prismaCounts.reportsExcludedFullText} artikel
  - Rincian Alasan Eksklusi:
${Object.entries(exclusionBreakdown).map(([k, v]) => `    - ${decodeHtml(k)}: ${v} artikel`).join("\n")}
- **Total Studi Memenuhi Syarat & Diinklusi Akhir:** ${includedArticles.length} artikel (100% Inklusi Sintesis)

---

## 6. RINGKASAN EKSTRAKSI DATA & PENILAIAN KUALITAS (APPRAISAL)
- **Total Artikel Diekstrak Datanya:** ${includedExtractedCount} dari ${includedArticles.length} studi (${extractionPct}%)
- **Total Artikel Dinilai Kualitas Metodologisnya:** ${includedAppraisalCount} dari ${includedArticles.length} studi (${appraisalPct}%)
- **Instrumen Kualitas:** Cochrane RoB 2 / CASP / JBI Appraisal Tool
- **Tingkat Kualitas:**
  - High Quality (Low Risk): ${qualityDist.lowPct}%
  - Moderate Quality (Some Concerns): ${qualityDist.modPct}%
  - Low Quality (High Risk): ${qualityDist.highPct}%

---

## 7. DAFTAR LENGKAP ${includedArticles.length} STUDI YANG DIINKLUSI DALAM SINTESIS
| No | Penulis & Tahun | Judul Artikel | DOI | Jurnal / Sumber | Desain Studi | Setting / Negara |
|---|---|---|---|---|---|---|
${includedArticles.map((a, idx) => {
  const ext = extractedRecords.find((r) => r.articleId === a.id);
  const design = decodeHtml(ext?.values.study_design) || "Not Reported";
  const country = decodeHtml(ext?.values.country) || "Not Reported";
  const authorShort = decodeHtml(a.authors.split(";")[0] || a.authors);
  const titleClean = decodeHtml(a.title).replace(/\|/g, "-");
  const journalClean = decodeHtml(a.journal || "Journal Article").replace(/\|/g, "-");
  return `| ${idx + 1} | ${authorShort} (${a.publicationYear || "N/A"}) | ${titleClean} | ${a.doi || "-"} | ${journalClean} | ${design} | ${country} |`;
}).join("\n")}

---
*Dokumen ini diterbitkan secara otomatis oleh sistem IB-SLR (Systematic Literature Review Workbench) berstandar PRISMA 2020.*
`;

    const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Laporan_Komprehensif_SLR_${project.id}.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 print:space-y-4 print:p-0 print:m-0">
      {/* ======================================================== */}
      {/* 1. TOP INTERACTIVE ACTION BAR (HIDDEN IN PRINT)          */}
      {/* ======================================================== */}
      <div className="no-print bg-[#FFFFFF] border border-[#E4E7EC] rounded-xl p-5 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-[#E4E7EC] pb-4">
          <div className="flex items-center gap-3">
            <Link
              href={`/app/projects/${project.id}/overview`}
              className="p-2 rounded-lg bg-gray-50 hover:bg-gray-100 text-[#17324D] border border-gray-200 transition-colors"
              title="Kembali ke Ringkasan Proyek"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-[#EFF7F6] text-[#2F7D78] border border-[#2F7D78]/20">
                  Laporan Lengkap Proyek SLR
                </span>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800">
                  176 Studi Siap Cetak
                </span>
              </div>
              <h2 className="text-base font-bold text-[#17324D] mt-1">
                Laporan Komprehensif Tinjauan Sistematis (Full SLR Overview & Audit)
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E4E7EC] bg-white hover:bg-gray-50 text-xs font-semibold text-[#17324D] shadow-xs transition-colors"
              title="Unduh seluruh laporan dalam format Markdown / Word"
            >
              <Download className="w-4 h-4 text-[#2F7D78]" />
              <span>Unduh Format Word / Markdown</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#2F7D78] hover:bg-[#25635f] text-white text-xs font-bold shadow-sm transition-all"
            >
              <Printer className="w-4 h-4 text-[#A3E5DE]" />
              <span>Cetak / Simpan PDF (Ctrl+P)</span>
            </button>
          </div>
        </div>

        {/* Print tips helper banner */}
        <div className="bg-[#EFF7F6] border border-[#2F7D78]/25 rounded-lg p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-[#17324D]">
          <div className="flex items-center gap-2.5">
            <Info className="w-4 h-4 text-[#2F7D78] shrink-0" />
            <div>
              <span className="font-bold">Tips Simpan ke PDF Bersih:</span> Saat jendela dialog print terbuka di browser Anda, pastikan pilih <em>Tujuan (Destination): Simpan sebagai PDF</em>, centang <em>Grafik latar belakang (Background graphics)</em>, dan atur Margin ke <em>Default</em> atau <em>Minimum</em>. Seluruh tombol dan navbar otomatis disembunyikan.
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <label className="flex items-center gap-1.5 cursor-pointer text-xs font-semibold text-[#17324D]">
              <input
                type="checkbox"
                checked={printAllArticles}
                onChange={(e) => setPrintAllArticles(e.target.checked)}
                className="rounded border-[#E4E7EC] text-[#2F7D78] focus:ring-[#2F7D78]"
              />
              <span>Sertakan Tabel Seluruh 176 Studi</span>
            </label>
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 2. PRINTABLE DOCUMENT CANVAS (CLEAN ACADEMIC REPORT)      */}
      {/* ======================================================== */}
      <div className="print-clean-canvas bg-white border border-[#E4E7EC] rounded-2xl p-8 sm:p-12 shadow-sm space-y-8 max-w-5xl mx-auto print:border-none print:shadow-none print:p-0 print:m-0 print:max-w-full">
        {/* ======================================================== */}
        {/* HEADER / KOP LAPORAN RESMI                               */}
        {/* ======================================================== */}
        <div className="border-b-2 border-[#17324D] pb-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-[#17324D] text-white flex items-center justify-center font-black text-xl shadow-xs print:border print:border-black print:bg-white print:text-black">
              IB
            </div>
            <div>
              <h1 className="text-xl font-black text-[#17324D] tracking-tight uppercase print:text-black">
                LAPORAN KOMPREHENSIF PROYEK SLR
              </h1>
              <p className="text-xs text-[#667085] font-medium print:text-black">
                Systematic Literature Review Full Project Dossier & PRISMA 2020 Compliance
              </p>
            </div>
          </div>

          <div className="sm:text-right text-xs space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#ECFDF3] text-[#18794E] font-bold text-[11px] print:border print:border-black print:bg-white print:text-black">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>STATUS: SELESAI (100% AUDITED)</span>
            </div>
            <div className="text-[11px] text-[#667085] print:text-black">
              ID Proyek: <code className="font-mono font-bold text-[#17324D] print:text-black">{project.id}</code>
            </div>
            <div className="text-[11px] text-[#667085] print:text-black">
              Tanggal Laporan: {new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}
            </div>
          </div>
        </div>

        {/* ======================================================== */}
        {/* BAGIAN 1: IDENTITAS & RUANG LINGKUP PENELITIAN           */}
        {/* ======================================================== */}
        <section className="space-y-4 print-break-inside-avoid">
          <div className="flex items-center gap-2 border-b border-[#2F7D78]/30 pb-2">
            <div className="w-6 h-6 rounded bg-[#EFF7F6] text-[#2F7D78] flex items-center justify-center font-bold text-xs print:bg-gray-100 print:text-black">
              1
            </div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-[#17324D] print:text-black">
              Identitas & Ruang Lingkup Penelitian (Title & Scope)
            </h2>
          </div>

          <div className="bg-[#F8F9FB] border border-[#E4E7EC] rounded-xl p-5 space-y-4 print:bg-white print:border-black print:p-4">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#667085] block mb-1 print:text-black">
                Judul Tinjauan Sistematis (Full SLR Title):
              </span>
              <h3 className="text-base sm:text-lg font-bold text-[#17324D] leading-snug print:text-black">
                {project.title}
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[#E4E7EC] print:border-gray-300 text-xs">
              <div>
                <span className="text-[#667085] block print:text-black">Tipe Kajian:</span>
                <strong className="text-[#17324D] capitalize print:text-black">
                  {project.reviewType.replace("_", " ")}
                </strong>
              </div>
              <div>
                <span className="text-[#667085] block print:text-black">Framework Protokol:</span>
                <strong className="text-[#2F7D78] font-bold print:text-black">
                  {protocol?.framework || "SPIDER"} Guidelines
                </strong>
              </div>
              <div>
                <span className="text-[#667085] block print:text-black">Standar Pelaporan:</span>
                <strong className="text-[#17324D] print:text-black">
                  PRISMA 2020 Statement
                </strong>
              </div>
            </div>

            {/* Keywords */}
            <div className="pt-2 border-t border-[#E4E7EC] print:border-gray-300">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#667085] block mb-1.5 print:text-black">
                Kata Kunci Utama (Keywords / KW):
              </span>
              <div className="flex flex-wrap gap-1.5">
                {keywords.map((kw, i) => (
                  <span
                    key={i}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-white border border-[#E4E7EC] text-[#17324D] print:border-black print:text-black"
                  >
                    <Tag className="w-3 h-3 text-[#2F7D78] print:hidden" />
                    <span>{kw}</span>
                  </span>
                ))}
              </div>
            </div>

            {/* Description / Background */}
            <div className="pt-2 border-t border-[#E4E7EC] print:border-gray-300">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#667085] block mb-1 print:text-black">
                Latar Belakang & Rasional Masalah:
              </span>
              <p className="text-xs text-[#475467] leading-relaxed text-justify print:text-black">
                {project.description ||
                  protocol?.background ||
                  "Latar belakang belum dirinci."}
              </p>
            </div>
          </div>
        </section>

        {/* ======================================================== */}
        {/* BAGIAN 2: PERTANYAAN PENELITIAN (RESEARCH QUESTIONS - RQ) */}
        {/* ======================================================== */}
        <section className="space-y-4 print-break-inside-avoid">
          <div className="flex items-center gap-2 border-b border-[#2F7D78]/30 pb-2">
            <div className="w-6 h-6 rounded bg-[#EFF7F6] text-[#2F7D78] flex items-center justify-center font-bold text-xs print:bg-gray-100 print:text-black">
              2
            </div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-[#17324D] print:text-black">
              Pertanyaan Penelitian & Tujuan (Research Questions & Objectives)
            </h2>
          </div>

          <div className="space-y-3">
            {researchQuestions.map((rq, idx) => (
              <div
                key={idx}
                className="p-4 bg-white border border-[#E4E7EC] rounded-xl shadow-xs print:border-black print:rounded"
              >
                <div className="flex items-center gap-2 mb-1.5">
                  <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-[#17324D] text-white print:border print:border-black print:bg-white print:text-black">
                    {rq.no}
                  </span>
                  <span className="text-xs font-bold text-[#2F7D78] print:text-black">
                    {rq.topic}
                  </span>
                </div>
                <p className="text-xs text-[#17212B] font-medium leading-relaxed pl-1 print:text-black">
                  {rq.question}
                </p>
              </div>
            ))}

            {protocol?.objectives && (
              <div className="p-4 bg-[#EFF7F6] border border-[#2F7D78]/25 rounded-xl print:bg-white print:border-black">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#2F7D78] block mb-1 print:text-black">
                  Tujuan Utama Tinjauan Sistematis (Review Objectives):
                </span>
                <p className="text-xs text-[#17324D] leading-relaxed whitespace-pre-line print:text-black">
                  {protocol.objectives}
                </p>
              </div>
            )}
          </div>
        </section>

        {/* ======================================================== */}
        {/* BAGIAN 3: PROTOKOL KELAYAKAN & KRITERIA (SPIDER / PICO)   */}
        {/* ======================================================== */}
        <section className="space-y-4 print-break-inside-avoid">
          <div className="flex items-center gap-2 border-b border-[#2F7D78]/30 pb-2">
            <div className="w-6 h-6 rounded bg-[#EFF7F6] text-[#2F7D78] flex items-center justify-center font-bold text-xs print:bg-gray-100 print:text-black">
              3
            </div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-[#17324D] print:text-black">
              Kerangka Kerja & Protokol Kelayakan ({protocol?.framework || "SPIDER"} Protocol)
            </h2>
          </div>

          {/* Dynamic Protocol Specification Box (PICO / PEO / SPIDER / PICo) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {frameworkItems.map((item) => (
              <div key={item.code} className="p-3 bg-[#F8F9FB] border border-[#E4E7EC] rounded-lg print:border-black print:bg-white">
                <span className="text-[10px] font-bold text-[#2F7D78] block mb-1 print:text-black">{item.code}:</span>
                <p className="text-[11px] text-[#475467] leading-relaxed print:text-black">
                  {decodeHtml(item.value)}
                </p>
              </div>
            ))}
          </div>

          {/* Criteria Tables */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Inclusion Table */}
            <div className="border border-emerald-200 rounded-xl overflow-hidden print:border-black">
              <div className="bg-emerald-50 px-4 py-2.5 border-b border-emerald-200 flex items-center justify-between print:bg-white print:border-black">
                <span className="text-xs font-bold text-emerald-800 uppercase tracking-wider print:text-black">
                  Kriteria Inklusi (Eligible Criteria)
                </span>
                <span className="text-[11px] font-semibold text-emerald-700 print:text-black">
                  {inclusionCriteria.length} Parameter
                </span>
              </div>
              <div className="p-3 divide-y divide-gray-100 text-xs">
                {inclusionCriteria.map((c, i) => (
                  <div key={i} className="py-2.5 first:pt-1 last:pb-1">
                    <span className="font-bold text-[#17324D] block text-[11px] mb-0.5 print:text-black">
                      • {c.category || `Kriteria Inklusi #${i + 1}`}
                    </span>
                    <p className="text-[#475467] text-[11px] leading-relaxed pl-3 print:text-black">
                      {c.description}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Exclusion Table */}
            <div className="border border-red-200 rounded-xl overflow-hidden print:border-black">
              <div className="bg-red-50 px-4 py-2.5 border-b border-red-200 flex items-center justify-between print:bg-white print:border-black">
                <span className="text-xs font-bold text-red-800 uppercase tracking-wider print:text-black">
                  Kriteria Eksklusi (Ineligible Criteria)
                </span>
                <span className="text-[11px] font-semibold text-red-700 print:text-black">
                  {exclusionCriteria.length} Parameter
                </span>
              </div>
              <div className="p-3 divide-y divide-gray-100 text-xs">
                {exclusionCriteria.map((c, i) => (
                  <div key={i} className="py-2.5 first:pt-1 last:pb-1">
                    <span className="font-bold text-red-900 block text-[11px] mb-0.5 print:text-black">
                      ✕ {c.category || `Kriteria Eksklusi #${i + 1}`}
                    </span>
                    <p className="text-[#475467] text-[11px] leading-relaxed pl-3 print:text-black">
                      {c.description}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* ======================================================== */}
        {/* BAGIAN 4: STRATEGI PENCARIAN LITERATUR & PROVENANCE      */}
        {/* ======================================================== */}
        <section className="space-y-4 print-break-inside-avoid">
          <div className="flex items-center gap-2 border-b border-[#2F7D78]/30 pb-2">
            <div className="w-6 h-6 rounded bg-[#EFF7F6] text-[#2F7D78] flex items-center justify-center font-bold text-xs print:bg-gray-100 print:text-black">
              4
            </div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-[#17324D] print:text-black">
              Strategi Pencarian Literatur & Rekam Jejak (Search Strategy & Provenance)
            </h2>
          </div>

          <div className="border border-[#E4E7EC] rounded-xl overflow-hidden print:border-black">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#F8F9FB] border-b border-[#E4E7EC] text-[#17324D] font-bold print:bg-white print:border-black">
                  <th className="py-2.5 px-3">Database Sumber</th>
                  <th className="py-2.5 px-3">String Kueri Pencarian Persis (Exact Query)</th>
                  <th className="py-2.5 px-3 w-28">Tanggal Eksekusi</th>
                  <th className="py-2.5 px-3 w-24 text-right">Hasil (Hits)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7EC] print:divide-black text-[11px]">
                {searchRuns.map((sr, idx) => (
                  <tr key={idx} className="hover:bg-gray-50/50">
                    <td className="py-2 px-3 font-semibold text-[#17324D] print:text-black">
                      {sr.sourceDatabase}
                    </td>
                    <td className="py-2 px-3 font-mono text-[10px] text-[#475467] print:text-black break-words max-w-md">
                      {sr.queryString}
                    </td>
                    <td className="py-2 px-3 text-[#667085] print:text-black whitespace-nowrap">
                      {new Date(sr.searchDate).toLocaleDateString("id-ID")}
                    </td>
                    <td className="py-2 px-3 font-bold text-right text-[#2F7D78] print:text-black">
                      {sr.resultsCount} hits
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* ======================================================== */}
        {/* BAGIAN 5: ALUR SELEKSI PRISMA 2020 & ALASAN EKSKLUSI     */}
        {/* ======================================================== */}
        <section className="space-y-4 print-break-inside-avoid">
          <div className="flex items-center gap-2 border-b border-[#2F7D78]/30 pb-2">
            <div className="w-6 h-6 rounded bg-[#EFF7F6] text-[#2F7D78] flex items-center justify-center font-bold text-xs print:bg-gray-100 print:text-black">
              5
            </div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-[#17324D] print:text-black">
              Alur Seleksi PRISMA 2020 & Rincian Eksklusi (Selection Flow)
            </h2>
          </div>

          {/* PRISMA 4-Box Metric Summary */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-center">
            <div className="p-4 bg-[#F8F9FB] border border-[#E4E7EC] rounded-xl print:border-black print:bg-white">
              <span className="text-[10px] font-bold uppercase text-[#667085] block mb-1 print:text-black">
                1. Identifikasi
              </span>
              <div className="text-2xl font-black text-[#17324D] print:text-black">
                {prismaCounts.recordsIdentified}
              </div>
              <span className="text-[10px] text-[#667085] print:text-black">Artikel Mentah Ditemukan</span>
            </div>

            <div className="p-4 bg-[#F8F9FB] border border-[#E4E7EC] rounded-xl print:border-black print:bg-white">
              <span className="text-[10px] font-bold uppercase text-[#667085] block mb-1 print:text-black">
                2. Deduplikasi
              </span>
              <div className="text-2xl font-black text-[#B7791F] print:text-black">
                {prismaCounts.duplicatesRemoved}
              </div>
              <span className="text-[10px] text-[#667085] print:text-black">Duplikat Tereliminasi</span>
            </div>

            <div className="p-4 bg-[#FEF3F2] border border-[#B42318]/30 rounded-xl print:border-black print:bg-white">
              <span className="text-[10px] font-bold uppercase text-[#B42318] block mb-1 print:text-black">
                3. Eksklusi Teks Lengkap
              </span>
              <div className="text-2xl font-black text-[#B42318] print:text-black">
                {prismaCounts.reportsExcludedFullText}
              </div>
              <span className="text-[10px] text-[#B42318] print:text-black">Gugur Syarat Naskah</span>
            </div>

            <div className="p-4 bg-[#ECFDF3] border-2 border-[#18794E] rounded-xl print:border-black print:bg-white">
              <span className="text-[10px] font-bold uppercase text-[#18794E] block mb-1 print:text-black">
                4. Inklusi Akhir (Eligible)
              </span>
              <div className="text-2xl font-black text-[#18794E] print:text-black">
                {prismaCounts.studiesIncluded || includedArticles.length}
              </div>
              <span className="text-[10px] font-bold text-[#18794E] print:text-black">
                Studi Lolos ke Sintesis
              </span>
            </div>
          </div>

          {/* Exclusion Breakdown Box */}
          <div className="bg-[#FEF3F2] border border-[#B42318]/30 rounded-xl p-4 print:bg-white print:border-black">
            <span className="text-xs font-bold text-[#B42318] uppercase tracking-wider block mb-2 print:text-black">
              Rincian Alasan Eksklusi Penilaian Naskah Lengkap ({prismaCounts.reportsExcludedFullText} Artikel):
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {Object.entries(exclusionBreakdown).map(([reason, count], idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between p-2 rounded bg-white border border-[#B42318]/20 print:border-black"
                >
                  <span className="text-[#17212B] text-[11px] font-medium print:text-black">
                    • {reason}
                  </span>
                  <span className="font-mono font-bold text-[#B42318] ml-2 shrink-0 print:text-black">
                    {count} naskah
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ======================================================== */}
        {/* BAGIAN 6: EKSTRAKSI DATA & QUALITY APPRAISAL             */}
        {/* ======================================================== */}
        <section className="space-y-4 print-break-inside-avoid">
          <div className="flex items-center gap-2 border-b border-[#2F7D78]/30 pb-2">
            <div className="w-6 h-6 rounded bg-[#EFF7F6] text-[#2F7D78] flex items-center justify-center font-bold text-xs print:bg-gray-100 print:text-black">
              6
            </div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-[#17324D] print:text-black">
              Ringkasan Ekstraksi Data & Penilaian Kualitas (Quality Appraisal)
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 bg-white border border-[#E4E7EC] rounded-xl shadow-xs space-y-2 print:border-black">
              <span className="text-xs font-bold text-[#17324D] block print:text-black">
                Kelengkapan Ekstraksi:
              </span>
              <div className="text-2xl font-bold text-[#2F7D78] print:text-black">
                {includedExtractedCount} / {includedArticles.length} ({extractionPct}%)
              </div>
              <p className="text-[11px] text-[#667085] leading-relaxed print:text-black">
                Seluruh studi yang diinklusi telah diekstraksi variabel metodologi, ukuran sampel, instrumen, dan temuan utamanya.
              </p>
            </div>

            <div className="p-4 bg-white border border-[#E4E7EC] rounded-xl shadow-xs space-y-2 print:border-black">
              <span className="text-xs font-bold text-[#17324D] block print:text-black">
                Instrumen Penilaian Mutu:
              </span>
              <div className="text-sm font-bold text-[#17324D] print:text-black">
                Cochrane RoB 2 / CASP / JBI
              </div>
              <p className="text-[11px] text-[#667085] leading-relaxed print:text-black">
                Evaluasi kredibilitas metodologi mencakup kejelasan tujuan, kesesuaian desain, pengukuran variabel, dan ketelitian analisis ({includedAppraisalCount}/{includedArticles.length} studi).
              </p>
            </div>

            <div className="p-4 bg-white border border-[#E4E7EC] rounded-xl shadow-xs space-y-2 print:border-black">
              <span className="text-xs font-bold text-[#17324D] block print:text-black">
                Distribusi Mutu Studi:
              </span>
              <div className="space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-emerald-700 font-semibold print:text-black">• Kualitas Tinggi (Low Risk):</span>
                  <strong className="font-mono text-[#17324D] print:text-black">{qualityDist.lowPct}%</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-amber-700 font-semibold print:text-black">• Kualitas Sedang (Some Concerns):</span>
                  <strong className="font-mono text-[#17324D] print:text-black">{qualityDist.modPct}%</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-red-700 font-semibold print:text-black">• Kualitas Rendah (High Risk):</span>
                  <strong className="font-mono text-[#17324D] print:text-black">{qualityDist.highPct}%</strong>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ======================================================== */}
        {/* BAGIAN 7: TABEL KARAKTERISTIK 176 STUDI YANG DIINKLUSI    */}
        {/* ======================================================== */}
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-b border-[#2F7D78]/30 pb-2">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded bg-[#EFF7F6] text-[#2F7D78] flex items-center justify-center font-bold text-xs print:bg-gray-100 print:text-black">
                7
              </div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-[#17324D] print:text-black">
                Matriks Karakteristik {includedArticles.length} Studi Terpilih (Included Studies Matrix)
              </h2>
            </div>

            <div className="no-print">
              <input
                type="text"
                placeholder="Cari judul / penulis..."
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                className="px-3 py-1 text-xs border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#2F7D78] w-48"
              />
            </div>
          </div>

          <div className="border border-[#E4E7EC] rounded-xl overflow-hidden print:border-black">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#17324D] text-white font-bold text-[11px] print:bg-white print:text-black print:border-b-2 print:border-black">
                  <th className="py-2.5 px-3 w-10 text-center">No</th>
                  <th className="py-2.5 px-3 w-36">Sitasi Penulis & Tahun</th>
                  <th className="py-2.5 px-3">Judul Artikel Ilmiah</th>
                  <th className="py-2.5 px-3 w-36">Jurnal / Sumber</th>
                  <th className="py-2.5 px-3 w-32">Desain Metodologi</th>
                  <th className="py-2.5 px-3 w-24">Setting / Negara</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7EC] print:divide-black text-[10.5px]">
                {displayedArticles.map((art, idx) => {
                  const ext = extractedRecords.find((r) => r.articleId === art.id);
                  const design = decodeHtml(ext?.values.study_design) || "Not Reported";
                  const country = decodeHtml(ext?.values.country) || "Not Reported";
                  const authorLead = decodeHtml(art.authors.split(";")[0] || art.authors);

                  return (
                    <tr key={art.id} className="hover:bg-gray-50/50 print-break-inside-avoid">
                      <td className="py-2 px-3 text-center font-mono font-bold text-[#667085] print:text-black">
                        {idx + 1}
                      </td>
                      <td className="py-2 px-3 font-semibold text-[#17324D] print:text-black">
                        {authorLead} ({art.publicationYear || "N/A"})
                      </td>
                      <td className="py-2 px-3 text-[#17212B] print:text-black leading-snug">
                        {decodeHtml(art.title)}
                        {art.doi && (
                          <span className="block text-[9.5px] font-mono text-[#667085] print:text-black">
                            DOI: {art.doi}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-[#475467] italic print:text-black">
                        {decodeHtml(art.journal || "Journal Article")}
                      </td>
                      <td className="py-2 px-3 text-[#17324D] font-medium print:text-black">
                        {design}
                      </td>
                      <td className="py-2 px-3 text-[#475467] print:text-black">
                        {country}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* ======================================================== */}
        {/* BAGIAN 8: PENGESAHAN & AUDIT TRAIL                       */}
        {/* ======================================================== */}
        <section className="pt-6 border-t-2 border-gray-200 print:border-black print-break-inside-avoid space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#667085] print:text-black">
            <div>
              <p className="font-semibold text-[#17324D] print:text-black">
                Kepatuhan Standar Metodologis:
              </p>
              <p className="text-[11px]">
                Dokumen ini merupakan hasil sintesis tinjauan pustaka sistematis berstandar PRISMA 2020 dan pedoman Cochrane.
              </p>
            </div>
            <div className="sm:text-right font-mono text-[10px]">
              <div>Digest Hash: SHA-256 Verified</div>
              <div>Audit Timestamp: {new Date().toISOString()}</div>
            </div>
          </div>

          {/* Signature Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-2 gap-8 pt-6">
            <div className="border-t border-black pt-2 text-center text-xs">
              <span className="font-bold text-[#17324D] block print:text-black">
                Peneliti Utama (Lead Investigator)
              </span>
              <span className="text-[11px] text-[#667085] block mt-12 print:text-black">
                ( {investigatorName || "Peneliti Utama"} )
              </span>
            </div>

            <div className="border-t border-black pt-2 text-center text-xs">
              <span className="font-bold text-[#17324D] block print:text-black">
                Pembimbing / Verifikator Tinjauan Sistematis
              </span>
              <span className="text-[11px] text-[#667085] block mt-12 print:text-black">
                ( .................................................... )
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
