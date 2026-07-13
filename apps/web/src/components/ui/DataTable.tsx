'use client';

import React from 'react';
import { DataGrid, GridColDef, DataGridProps } from '@mui/x-data-grid';

export interface DataTableProps extends Omit<DataGridProps, 'columns'> {
  columns: GridColDef[];
  rows: any[];
}

export function DataTable({ columns, rows, ...rest }: DataTableProps) {
  return (
    <div className="bg-white border border-[#EADFC8] rounded-xl overflow-hidden shadow-sm w-full">
      <DataGrid
        rows={rows}
        columns={columns}
        checkboxSelection
        disableRowSelectionOnClick
        autoHeight
        sx={{
          border: 'none',
          // Remove default outline
          '&.MuiDataGrid-root': {
            border: 'none',
          },
          '& .MuiDataGrid-withBorderColor': {
            borderColor: '#F6EEDB',
          },
          // Header styling
          '& .MuiDataGrid-columnHeaders': {
            backgroundColor: '#F6EEDB',
            borderBottom: '1px solid #EADFC8',
            color: '#8A9270',
            fontSize: '11px',
            fontWeight: 600,
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            minHeight: '44px !important',
            maxHeight: '44px !important',
            borderRadius: 0,
          },
          '& .MuiDataGrid-columnHeaderTitle': {
            fontWeight: 600,
          },
          '& .MuiDataGrid-columnSeparator': {
            display: 'none', // cleaner look
          },
          // Cell styling
          '& .MuiDataGrid-cell': {
            borderBottom: '1px solid #F6EEDB',
            padding: '16px',
            color: '#2F3A22',
            fontSize: '12px',
            display: 'flex',
            alignItems: 'center', // can be customized via renderCell if top alignment is needed
          },
          '& .MuiDataGrid-cell:focus, & .MuiDataGrid-cell:focus-within': {
            outline: 'none',
          },
          '& .MuiDataGrid-columnHeader:focus, & .MuiDataGrid-columnHeader:focus-within': {
            outline: 'none',
          },
          // Row styling
          '& .MuiDataGrid-row': {
            transition: 'background-color 0.2s',
            '&:hover': {
              backgroundColor: '#FFF8EC',
            },
          },
          '& .MuiDataGrid-row.Mui-selected': {
            backgroundColor: '#FFF8EC',
            '&:hover': {
              backgroundColor: '#FFF8EC',
            },
          },
          // Checkboxes
          '& .MuiCheckbox-root': {
            color: '#E2D4B8',
            '&.Mui-checked': {
              color: '#546B41',
            },
          },
          // Footer
          '& .MuiDataGrid-footerContainer': {
            borderTop: '1px solid #EADFC8',
            backgroundColor: '#FFF8EC',
            color: '#8A9270',
            minHeight: '50px',
          },
          ...rest.sx,
        }}
        {...rest}
      />
    </div>
  );
}
