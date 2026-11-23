import { ResourceCrudPage } from '../components/ResourceCrudPage/ResourceCrudPage';
import { useFilamentTypes } from '../api/filamentTypes';
import {
  PrinterAsset,
  usePrinterAssets,
  useCreatePrinterAsset,
  useUpdatePrinterAsset,
  useDeletePrinterAsset,
} from '../api/printerAssets';

export default function PrinterAssetsPage() {
  return (
    <ResourceCrudPage<PrinterAsset>
      resourceName="Ativo de Impressora"
      useList={usePrinterAssets}
      useCreate={useCreatePrinterAsset}
      useUpdate={useUpdatePrinterAsset}
      useDelete={useDeletePrinterAsset}
      columns={[
        { key: 'name', label: 'Nome' },
        { key: 'purchasePriceBRL', label: 'Preço de compra', format: (v) => `R$ ${Number(v).toFixed(2)}` },
        { key: 'lifespanHours', label: 'Vida útil (h)' },
        { key: 'mqttEnabled', label: 'MQTT', format: (v) => (v ? 'Ativado' : 'Desativado') },
      ]}
      formFields={[
        { key: 'name', label: 'Nome', type: 'text' },
        { key: 'purchasePriceBRL', label: 'Preço de compra (R$)', type: 'number' },
        { key: 'lifespanHours', label: 'Vida útil (horas)', type: 'number' },
        { key: 'ipAddress', label: 'IP da impressora', type: 'text' },
        { key: 'accessCode', label: 'Código de acesso (LAN)', type: 'text' },
        { key: 'serialNumber', label: 'Número de série', type: 'text' },
        { key: 'mqttEnabled', label: 'Ativar integração MQTT', type: 'boolean' },
        {
          key: 'amsTraySlots',
          label: 'Filamento em cada slot do AMS',
          type: 'ams-slot-list',
          useFilamentTypeOptions: () => {
            const { data } = useFilamentTypes();
            return { data: data?.map((t) => ({ _id: t._id, label: `${t.name} (${t.brand})` })) };
          },
        },
      ]}
    />
  );
}
