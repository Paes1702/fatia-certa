import { ResourceCrudPage } from '../components/ResourceCrudPage/ResourceCrudPage';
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
      ]}
      formFields={[
        { key: 'name', label: 'Nome', type: 'text' },
        { key: 'purchasePriceBRL', label: 'Preço de compra (R$)', type: 'number' },
        { key: 'lifespanHours', label: 'Vida útil (horas)', type: 'number' },
      ]}
    />
  );
}
