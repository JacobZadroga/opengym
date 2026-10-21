import type {Metadata} from 'next';
export const metadata:Metadata={title:'openGym',description:'Private workout tracking, synced with D1.'};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>}
