import { NextResponse } from 'next/server';
import { verifyApiAuth } from '@/lib/authGuard';
import { getCloudObject, saveCloudObject } from '@/lib/cloudStore';
import { DEFAULT_COMPETITION_DATA, sortStandings, CompetitionData } from '@/data/competitionData';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

export async function GET(request: Request) {
  const authError = verifyApiAuth(request);
  if (authError) return authError;

  try {
    const cloudObj = await getCloudObject('competition.json');
    const hasCloudData =
      cloudObj &&
      Array.isArray(cloudObj.standings) &&
      cloudObj.standings.length > 0 &&
      Array.isArray(cloudObj.fixtures);

    const data: CompetitionData = hasCloudData
      ? {
          season: cloudObj.season || DEFAULT_COMPETITION_DATA.season,
          competitionName: cloudObj.competitionName || DEFAULT_COMPETITION_DATA.competitionName,
          phaseName: cloudObj.phaseName || DEFAULT_COMPETITION_DATA.phaseName,
          promotionSpots: typeof cloudObj.promotionSpots === 'number' ? cloudObj.promotionSpots : DEFAULT_COMPETITION_DATA.promotionSpots,
          updatedAt: cloudObj.updatedAt || DEFAULT_COMPETITION_DATA.updatedAt,
          standings: sortStandings(cloudObj.standings),
          fixtures: cloudObj.fixtures,
        }
      : {
          ...DEFAULT_COMPETITION_DATA,
          standings: sortStandings(DEFAULT_COMPETITION_DATA.standings),
        };

    return NextResponse.json(
      { success: true, data },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
          'Pragma': 'no-cache',
          'Expires': '0',
        },
      }
    );
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao carregar classificação' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const authError = verifyApiAuth(request);
  if (authError) return authError;

  try {
    const body = await request.json();
    if (!body || !Array.isArray(body.standings) || !Array.isArray(body.fixtures)) {
      return NextResponse.json({ error: 'Payload inválido (standings e fixtures obrigatórios).' }, { status: 400 });
    }

    const sanitized: CompetitionData = {
      season: body.season || DEFAULT_COMPETITION_DATA.season,
      competitionName: body.competitionName || DEFAULT_COMPETITION_DATA.competitionName,
      phaseName: body.phaseName || DEFAULT_COMPETITION_DATA.phaseName,
      promotionSpots: typeof body.promotionSpots === 'number' ? body.promotionSpots : 2,
      updatedAt: new Date().toISOString(),
      standings: sortStandings(body.standings),
      fixtures: body.fixtures,
    };

    const ok = await saveCloudObject('competition.json', sanitized);
    if (!ok) {
      return NextResponse.json({ success: false, error: 'Erro ao gravar na nuvem.' }, { status: 503 });
    }

    return NextResponse.json({
      success: true,
      data: sanitized,
      message: 'Classificação e calendário atualizados com sucesso na nuvem.',
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao guardar classificação' }, { status: 500 });
  }
}
