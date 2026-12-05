#!/bin/bash
NOW=$(date +%s); FROM=$((NOW-86400*30))
t(){ echo "=== $1"; curl -sS -m 20 -D /tmp/h -o /tmp/b -H "Origin: https://thinhnextgen2025.github.io" -H "User-Agent: Mozilla/5.0" "${@:2}" "$1"; echo "code=$?"; grep -i -E "^HTTP|access-control-allow-origin" /tmp/h; head -c 300 /tmp/b; echo; }
t "https://services.entrade.com.vn/chart-api/v2/ohlcs/stock?from=$FROM&to=$NOW&symbol=FPT&resolution=1D"
t "https://dchart-api.vndirect.com.vn/dchart/history?resolution=D&symbol=FPT&from=$FROM&to=$NOW"
t "https://apipubaws.tcbs.com.vn/stock-insight/v1/stock/bars-long-term?ticker=FPT&type=stock&resolution=D&countBack=10&to=$NOW"
t "https://trading.vietcap.com.vn/api/chart/OHLCChart/gap-chart" -X POST -H "Content-Type: application/json" -H "Referer: https://trading.vietcap.com.vn/" --data "{\"timeFrame\":\"ONE_DAY\",\"symbols\":[\"FPT\"],\"to\":$NOW,\"countBack\":10}"
t "https://query1.finance.yahoo.com/v8/finance/chart/FPT.VN?range=1mo&interval=1d"
t "https://finfo-api.vndirect.com.vn/v4/stocks?q=type:IFC,ETF,STOCK~floor:HOSE~indexCode:VN30&size=40"
t "https://api-finfo.vndirect.com.vn/v4/ratios/latest?filter=itemCode:51003,51006&where=code:FPT&order=reportDate&fields=itemCode,value"
t "https://services.entrade.com.vn/chart-api/v2/ohlcs/index?from=$FROM&to=$NOW&symbol=VN30&resolution=1D"
t "https://bgapidatafeed.vps.com.vn/getliststockdata/FPT,VNM"
t "https://bgapidatafeed.vps.com.vn/getlistckindex/VN30"
