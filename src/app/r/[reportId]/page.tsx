import { getPublicReport } from '@/actions/health-analytics-actions';
import { notFound } from 'next/navigation';
import PublicReportView from './PublicReportView';

interface PageProps {
    params: Promise<{ reportId: string }>;
}

export async function generateMetadata({ params }: PageProps) {
    const { reportId } = await params;
    const report = await getPublicReport(reportId);
    if (!report) return { title: 'รายงานวิเคราะห์สุขภาพ - SpaceGym OS' };
    return {
        title: `รายงานสุขภาพ ${report.userName || 'ลูกค้า'} | Health Score ${report.aiAnalysis.healthScore}/100`,
        description: report.aiAnalysis.executiveSummary?.slice(0, 150),
        openGraph: {
            title: `รายงานสุขภาพ ${report.userName || 'ลูกค้า'}`,
            description: `Health Score: ${report.aiAnalysis.healthScore}/100 — ${report.primaryRangeLabel}`,
        },
    };
}

export default async function PublicReportPage({ params }: PageProps) {
    const { reportId } = await params;
    const report = await getPublicReport(reportId);
    if (!report) notFound();
    return <PublicReportView report={report} />;
}
