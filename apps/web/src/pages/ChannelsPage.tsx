import { ResourceCrudPage } from '../components/ResourceCrudPage/ResourceCrudPage';
import { Channel, useChannels, useCreateChannel, useUpdateChannel, useDeleteChannel } from '../api/channels';

export default function ChannelsPage() {
  return (
    <ResourceCrudPage<Channel>
      resourceName="Canal de Venda"
      useList={useChannels}
      useCreate={useCreateChannel}
      useUpdate={useUpdateChannel}
      useDelete={useDeleteChannel}
      columns={[
        { key: 'name', label: 'Nome' },
        {
          key: 'type',
          label: 'Tipo',
          format: (v) => ({ marketplace: 'Marketplace', pessoal: 'Pessoal', b2b: 'B2B' }[v as string] ?? String(v)),
        },
        { key: 'feePercent', label: 'Taxa do canal', format: (v) => `${(Number(v) * 100).toFixed(1)}%` },
        { key: 'fixedFeeBRL', label: 'Taxa fixa', format: (v) => `R$ ${Number(v).toFixed(2)}` },
        { key: 'paymentFeePercent', label: 'Taxa de pagamento', format: (v) => `${(Number(v) * 100).toFixed(1)}%` },
      ]}
      formFields={[
        { key: 'name', label: 'Nome', type: 'text' },
        {
          key: 'type',
          label: 'Tipo',
          type: 'select',
          options: [
            { value: 'marketplace', label: 'Marketplace' },
            { value: 'pessoal', label: 'Pessoal (amigo/família)' },
            { value: 'b2b', label: 'B2B (loja parceira)' },
          ],
        },
        { key: 'feePercent', label: 'Taxa do canal (fração, ex. 0.12 = 12%)', type: 'number' },
        { key: 'fixedFeeBRL', label: 'Taxa fixa (R$)', type: 'number' },
        { key: 'paymentFeePercent', label: 'Taxa de pagamento (fração)', type: 'number' },
        { key: 'requiresInvoice', label: 'Exige nota fiscal', type: 'boolean' },
      ]}
    />
  );
}
