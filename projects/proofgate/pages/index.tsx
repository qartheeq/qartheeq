import Head from 'next/head';
import { Center } from '../web/Center.tsx';
import { run } from '../src/center/run.ts';
import { azureConfig } from '../src/center/risk.ts';
import type { Samples } from '../src/center/types.ts';
import samples from '../generated/samples.json';
import type { GetServerSidePropsContext, InferGetServerSidePropsType } from 'next';

export function getServerSideProps({ res }: GetServerSidePropsContext) {
  res.setHeader('Cache-Control', 'private, no-store');
  return { props: { initial: run(samples as Samples, 'unsafe', 'pending'), azure: !!azureConfig() } };
}
export default function Home(props: InferGetServerSidePropsType<typeof getServerSideProps>) {
  return (
    <>
      <Head>
        <title>ProofGate · AI Engineering Control Center</title>
        <meta
          name="description"
          content="Review a change, inspect independent tests and follow the release decision."
        />
      </Head>
      <Center {...props} />
    </>
  );
}
